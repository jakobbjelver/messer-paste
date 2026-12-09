package httpapi

import (
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jakobbjelver/messer-paste/internal/paste"
)

// Uploads are the first half of a paste: the bytes land in the hopper first, and the paste is created
// afterwards from ids alone. That is what makes one request per file possible — a slow attachment can
// fail, retry and be counted on its own, while the paste request itself carries nothing that any
// timeout could cut.

// stageUpload accepts exactly one file. Its size and pixel dimensions are measured from the bytes that
// landed, and the metadata written beside them is the only thing a later paste request can read: no
// number here is taken from the client.
func (s *Server) stageUpload(w http.ResponseWriter, r *http.Request) {
	cfg := s.conf()
	counted := &countingBody{ReadCloser: r.Body}
	r.Body = http.MaxBytesReader(w, counted, cfg.MaxFile+(1<<20))
	fail := func(err error) {
		s.log.Warn("upload parse failed", "path", r.URL.Path, "bytes", counted.n,
			"content_type", r.Header.Get("Content-Type"), "err", err)
		s.fail(w, r, mapLimit(err))
	}

	reader, err := r.MultipartReader()
	if err != nil {
		fail(err)
		return
	}
	id, dir, err := s.tree.NewStaging()
	if err != nil {
		s.fail(w, r, err)
		return
	}
	drop := func() { _ = os.RemoveAll(dir) }

	fields := make(map[string]string, 2)
	var staged *paste.Staged
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			drop()
			fail(err)
			return
		}
		if part.FileName() == "" {
			raw, err := io.ReadAll(io.LimitReader(part, 256))
			part.Close()
			if err != nil {
				drop()
				fail(err)
				return
			}
			fields[part.FormName()] = string(raw)
			continue
		}
		if staged != nil {
			// One request, one file. A second part is a client bug, not a batch.
			part.Close()
			drop()
			writeError(w, http.StatusBadRequest, "E_INVALID")
			return
		}
		name := paste.SafeName(part.FileName())
		dst := filepath.Join(dir, name)
		out, err := os.Create(dst)
		if err != nil {
			part.Close()
			drop()
			s.fail(w, r, err)
			return
		}
		size, err := io.Copy(out, io.LimitReader(part, cfg.MaxFile+1))
		out.Close()
		part.Close()
		if err != nil {
			drop()
			fail(err)
			return
		}
		if size > cfg.MaxFile {
			drop()
			s.fail(w, r, paste.ErrTooLarge)
			return
		}
		mimeType := strings.TrimSpace(part.Header.Get("Content-Type"))
		if mimeType == "" || mimeType == "application/octet-stream" {
			mimeType = sniff(dst)
		}
		width, height := 0, 0
		if strings.HasPrefix(mimeType, "image/") {
			width, height = paste.ImageSize(dst)
		}
		staged = &paste.Staged{ID: id, Name: name, Mime: mimeType, Size: size, Width: width, Height: height}
	}
	if staged == nil {
		drop()
		writeError(w, http.StatusBadRequest, "E_INVALID")
		return
	}
	staged.Origin = paste.NormalizeOrigin(fields["origin"])
	staged.CreatedAt = time.Now().Unix()
	if err := s.tree.WriteStaged(*staged); err != nil {
		drop()
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, stagedDTO{
		ID: staged.ID, Name: staged.Name, Mime: staged.Mime, Size: staged.Size,
		Width: staged.Width, Height: staged.Height, Origin: staged.Origin,
	})
}

// resolveStaged turns the request's `upload=` fields into files the service can place. An id that has
// expired answers E_GONE with a sentence the composer can show against the file, because "gone" there
// means "attach it again", not "your paste was deleted".
func (s *Server) resolveStaged(fields map[string]string) ([]paste.Incoming, []string, error) {
	raw := strings.TrimSpace(fields["upload"])
	if raw == "" {
		return nil, nil, nil
	}
	var in []paste.Incoming
	var ids []string
	for _, id := range strings.Split(raw, ",") {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		if !paste.ValidStagedID(id) {
			return nil, nil, errBadRequest
		}
		meta, err := s.tree.ReadStaged(id)
		if err != nil {
			return nil, nil, paste.ErrUploadGone
		}
		in = append(in, paste.Incoming{
			Name:     meta.Name,
			Mime:     meta.Mime,
			TempPath: s.tree.StagedPath(meta.ID, meta.Name),
			Size:     meta.Size,
			Origin:   meta.Origin,
		})
		ids = append(ids, id)
	}
	return in, ids, nil
}

// dropStaged clears the hopper once the bytes belong to a paste. It is best effort on purpose: a
// directory the sweeper would delete anyway must never fail a save that already succeeded.
func (s *Server) dropStaged(ids []string) {
	for _, id := range ids {
		if err := s.tree.DropStaged(id); err != nil {
			s.log.Warn("drop staged upload", "id", id, "err", err)
		}
	}
}
