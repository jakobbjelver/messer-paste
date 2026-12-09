package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/jakobbjelver/messer-paste/internal/paste"
)

func (s *Server) listPastes(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	limit := s.conf().RecentPageSize
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if value, err := strconv.Atoi(raw); err == nil {
			limit = value
		}
	}
	query := r.URL.Query().Get("q")
	if len([]rune(query)) < s.conf().SearchMinChars {
		// A two-character floor exists so a stray keystroke does not scan the archive; below it,
		// the list answers as if nothing was asked.
		query = ""
	}
	result, err := s.svc.List(r.Context(), paste.ListOptions{
		Query:  query,
		Limit:  limit,
		Cursor: r.URL.Query().Get("cursor"),
	})
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, dtoList(result, time.Since(started)))
}

func (s *Server) getPaste(w http.ResponseWriter, r *http.Request) {
	p, err := s.svc.Get(r.Context(), slugOf(r), true)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, dtoPaste(p))
}

func (s *Server) createPaste(w http.ResponseWriter, r *http.Request) {
	key := r.Header.Get("Idempotency-Key")
	if body, found, err := s.store.Idempotent(r.Context(), key); err == nil && found {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Idempotent-Replay", "true")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write(body)
		return
	}
	fields, files, cleanup, err := s.parse(w, r)
	defer cleanup()
	if err != nil {
		s.fail(w, r, err)
		return
	}
	staged, stagedIDs, err := s.resolveStaged(fields)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	files = append(files, staged...)
	auto := s.conf().AutoTitle
	in := paste.CreateInput{
		Title:      fields["title"],
		Text:       fields["text"],
		Language:   fields["language"],
		ExpiresIn:  expiresIn(fields["expires_in"]),
		Visibility: fields["visibility"],
		Password:   fields["password"],
		MaxViews:   maxViews(fields["max_views"]),
		Burn:       fields["burn"] == "1",
		Files:      files,
		AutoTitle:  &auto,
	}
	if cap, ok := s.policy(w, in.Visibility, in.Burn, in.Password, in.MaxViews, len(files)); !ok {
		return
	} else {
		in.MaxViews = cap
	}
	p, err := s.svc.Create(r.Context(), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	// The bytes are in the paste's own directory now, so the hopper's copy is finished with. On any
	// failure above it stays, which is what makes "retry just this file" cheap.
	s.dropStaged(stagedIDs)
	body, err := json.Marshal(dtoPaste(p))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	_ = s.store.SaveIdempotent(r.Context(), key, body)
	writeJSONBytes(w, http.StatusCreated, body)
}

func (s *Server) updatePaste(w http.ResponseWriter, r *http.Request) {
	slug := slugOf(r)
	fields, files, cleanup, err := s.parse(w, r)
	defer cleanup()
	if err != nil {
		s.fail(w, r, err)
		return
	}
	staged, stagedIDs, err := s.resolveStaged(fields)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	files = append(files, staged...)
	auto := s.conf().AutoTitle
	in := paste.UpdateInput{
		Title:         fields["title"],
		Text:          fields["text"],
		Language:      fields["language"],
		ExpiresIn:     expiresIn(fields["expires_in"]),
		Visibility:    fields["visibility"],
		Password:      fields["password"],
		ClearPassword: fields["clear_password"] == "1",
		MaxViews:      maxViews(fields["max_views"]),
		Burn:          fields["burn"] == "1",
		Files:         files,
		AutoTitle:     &auto,
	}
	for _, raw := range strings.Split(fields["keep"], ",") {
		raw = strings.TrimSpace(raw)
		if raw != "" {
			in.Keep = append(in.Keep, raw)
		}
	}
	if cap, ok := s.policy(w, in.Visibility, in.Burn, in.Password, in.MaxViews, len(files)); !ok {
		return
	} else {
		in.MaxViews = cap
	}
	p, err := s.svc.Update(r.Context(), slug, in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	s.dropStaged(stagedIDs)
	writeJSON(w, http.StatusOK, dtoPaste(p))
}

func (s *Server) deletePaste(w http.ResponseWriter, r *http.Request) {
	if err := s.svc.Delete(r.Context(), slugOf(r)); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) purgePastes(w http.ResponseWriter, r *http.Request) {
	n, err := s.svc.Purge(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"deleted": n})
}

func (s *Server) rawPaste(w http.ResponseWriter, r *http.Request) {
	s.serveRaw(w, r, slugOf(r))
}

func (s *Server) serveRaw(w http.ResponseWriter, r *http.Request, slug string) {
	text, _, err := s.svc.Raw(r.Context(), slug)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=60")
	_, _ = io.WriteString(w, text)
}

func (s *Server) filePaste(w http.ResponseWriter, r *http.Request) {
	s.serveFile(w, r, slugOf(r))
}

func (s *Server) serveFile(w http.ResponseWriter, r *http.Request, slug string) {
	id := chi.URLParam(r, "id")
	if id == "" {
		writeError(w, http.StatusNotFound, "E_NOT_FOUND")
		return
	}
	// ?w=1024 asks for the derivative the row says was written at upload. An unknown width is a 404,
	// never a silent fallback to the original: a srcset candidate that quietly weighs 4 MB is worse
	// than one the browser never chose.
	width := 0
	if raw := r.URL.Query().Get("w"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 {
			writeError(w, http.StatusBadRequest, "E_INVALID")
			return
		}
		width = parsed
	}
	handle, file, contentType, err := s.svc.File(r.Context(), slug, id, width)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	defer handle.Close()

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// A file's public id is its identity and is never reused, so this URL's bytes never change: the
	// browser may keep them for as long as it likes without asking again. Burn pastes never reach
	// this handler (the service answers ErrBurnNeeded first), so nothing here outlives a burn.
	w.Header().Set("ETag", fmt.Sprintf(`"%s-%d"`, file.PublicID, width))
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")

	// A file the browser can render is opened, not saved; anything else is only ever a download.
	// HTML never counts as viewable: a paste is user content and must not render as a page here.
	viewable := viewableMime(contentType)
	saving := r.URL.Query().Get("download") == "1"
	if viewable && !saving {
		w.Header().Set("Content-Disposition", "inline")
	} else {
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": file.Name}))
	}
	http.ServeContent(w, r, file.Name, timeZero, handle)
}

func (s *Server) revealPaste(w http.ResponseWriter, r *http.Request) {
	out, err := s.svc.Reveal(r.Context(), slugOf(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// countingBody counts what actually arrived. A parse failure is the only evidence a cut upload
// leaves behind, so it is logged with the number of bytes the body delivered.
type countingBody struct {
	io.ReadCloser
	n int64
}

func (c *countingBody) Read(p []byte) (int, error) {
	n, err := c.ReadCloser.Read(p)
	c.n += int64(n)
	return n, err
}

// parse streams every part to a staging dir inside the content root. Fields are buffered (they are
// small), files are never held in memory.
func (s *Server) parse(w http.ResponseWriter, r *http.Request) (map[string]string, []paste.Incoming, func(), error) {
	noop := func() {}
	counted := &countingBody{ReadCloser: r.Body}
	r.Body = http.MaxBytesReader(w, counted, s.conf().MaxPaste+(1<<20))
	// Every failure here is logged with the bytes received: a truncated body is otherwise
	// indistinguishable from a malformed request in the log, and that ambiguity cost a diagnosis.
	fail := func(err error) error {
		s.log.Warn("upload parse failed",
			"path", r.URL.Path,
			"bytes", counted.n,
			"content_type", r.Header.Get("Content-Type"),
			"err", err,
		)
		return mapLimit(err)
	}

	reader, err := r.MultipartReader()
	if err != nil {
		return nil, nil, noop, fail(err)
	}
	tmp, err := s.tree.TempDir()
	if err != nil {
		return nil, nil, noop, err
	}
	cleanup := func() { _ = os.RemoveAll(tmp) }

	fields := make(map[string]string, 8)
	var files []paste.Incoming
	var total int64

	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			cleanup()
			return nil, nil, noop, fail(err)
		}

		if part.FileName() == "" {
			raw, err := io.ReadAll(io.LimitReader(part, s.conf().MaxText+1))
			part.Close()
			if err != nil {
				cleanup()
				return nil, nil, noop, fail(err)
			}
			name := part.FormName()
			if (name == "keep" || name == "upload") && fields[name] != "" {
				fields[name] += "," + string(raw)
			} else {
				fields[name] = string(raw)
			}
			continue
		}

		name := paste.SafeName(part.FileName())
		dst := filepath.Join(tmp, fmt.Sprintf("%d-%s", len(files), name))
		out, err := os.Create(dst)
		if err != nil {
			part.Close()
			cleanup()
			return nil, nil, noop, err
		}
		size, err := io.Copy(out, io.LimitReader(part, s.conf().MaxFile+1))
		out.Close()
		part.Close()
		if err != nil {
			cleanup()
			return nil, nil, noop, fail(err)
		}
		if size > s.conf().MaxFile {
			cleanup()
			return nil, nil, noop, paste.ErrTooLarge
		}
		total += size
		if total > s.conf().MaxPaste {
			cleanup()
			return nil, nil, noop, paste.ErrTooLarge
		}
		mimeType := strings.TrimSpace(part.Header.Get("Content-Type"))
		if mimeType == "" || mimeType == "application/octet-stream" {
			mimeType = sniff(dst)
		}
		files = append(files, paste.Incoming{Name: name, Mime: mimeType, TempPath: dst, Size: size})
	}

	if len(fields["text"]) > int(s.conf().MaxText) {
		cleanup()
		return nil, nil, noop, paste.ErrTextTooBig
	}
	return fields, files, cleanup, nil
}

func mapLimit(err error) error {
	var limit *http.MaxBytesError
	if errors.As(err, &limit) {
		return paste.ErrTooLarge
	}
	// A body that ends before its last part is a cut connection — a phone that lost its uplink or an
	// edge that closed the request at its own timeout — and it must not be reported as a malformed
	// request. The parse error itself only exists as text, so both shapes are matched here.
	if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, context.Canceled) ||
		strings.Contains(err.Error(), "unexpected EOF") ||
		strings.Contains(err.Error(), "malformed MIME header") {
		return paste.ErrUploadCut
	}
	return errBadRequest
}

func sniff(path string) string {
	handle, err := os.Open(path)
	if err != nil {
		return "application/octet-stream"
	}
	defer handle.Close()
	buffer := make([]byte, 512)
	n, _ := handle.Read(buffer)
	return http.DetectContentType(buffer[:n])
}

// viewableMime is the inline set. Deliberately narrow: images, PDFs and plain text. text/html and
// SVG are user content that a browser would execute, so they download instead.
func viewableMime(mimeType string) bool {
	switch {
	case strings.HasPrefix(mimeType, "image/") && mimeType != "image/svg+xml":
		return true
	case mimeType == "application/pdf":
		return true
	case strings.HasPrefix(mimeType, "text/") && mimeType != "text/html":
		return true
	default:
		return false
	}
}

func inlineImage(mimeType string) bool {
	switch mimeType {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		return true
	}
	return false
}

func slugOf(r *http.Request) string {
	slug := chi.URLParam(r, "slug")
	if !paste.ValidateSlug(slug) {
		return ""
	}
	return slug
}

// maxViews 0 means "no cap": the form always sends the field, so a missing value is not a signal.
func maxViews(raw string) int64 {
	value, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil || value < 0 {
		return 0
	}
	return value
}

func expiresIn(raw string) int64 {
	value, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil || value < 0 {
		return 0
	}
	return value
}
