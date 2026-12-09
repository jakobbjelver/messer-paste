package paste

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// Staging is the upload hopper: bytes that have arrived but do not belong to a paste yet.
//
// It exists so the paste's own request carries no bytes. A phone on a slow uplink sends one file per
// request, each with its own progress and its own retry, and the paste is created only once every
// file is already on the disk — so an upload that dies takes nothing else with it, and a paste never
// exists half-built.

var stagedIDRe = regexp.MustCompile(`^[a-f0-9]{16}$`)

const stagedMeta = ".meta.json"

// Staged is one upload, as the server measured it. Nothing here is taken from the client: the size
// and the pixel dimensions are read from the bytes that actually landed, which is what makes the
// paste request safe to build from an id alone.
type Staged struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Mime      string `json:"mime"`
	Size      int64  `json:"size"`
	Width     int    `json:"width,omitempty"`
	Height    int    `json:"height,omitempty"`
	Origin    string `json:"origin,omitempty"`
	CreatedAt int64  `json:"created_at"`
}

// ValidStagedID is the only shape a staging directory may have. Anything else is not a handle.
func ValidStagedID(id string) bool { return stagedIDRe.MatchString(id) }

// Staging is the directory one upload lives in.
func (s *Storage) Staging(id string) string { return filepath.Join(s.root, ".staging", id) }

// NewStaging mints an id and an empty directory for one upload.
func (s *Storage) NewStaging() (string, string, error) {
	raw := make([]byte, 8)
	if _, err := rand.Read(raw); err != nil {
		return "", "", err
	}
	id := hex.EncodeToString(raw)
	dir := s.Staging(id)
	return id, dir, os.MkdirAll(dir, 0o755)
}

// StagedPath is the blob inside a staging directory. The name comes from the metadata the server
// wrote, so a reader never joins a string that arrived in a request.
func (s *Storage) StagedPath(id, name string) string {
	return filepath.Join(s.Staging(id), SafeName(name))
}

// WriteStaged records the upload's metadata last, through a rename: a directory without metadata is
// an upload that never finished, and the sweeper deletes it rather than guessing.
func (s *Storage) WriteStaged(meta Staged) error {
	body, err := json.Marshal(meta)
	if err != nil {
		return err
	}
	final := filepath.Join(s.Staging(meta.ID), stagedMeta)
	partial := final + ".part"
	if err := os.WriteFile(partial, body, 0o644); err != nil {
		return err
	}
	return os.Rename(partial, final)
}

// ReadStaged answers ErrGone for an id that expired, never existed, or whose metadata is unreadable:
// all three mean the same thing to a client, "attach the file again".
func (s *Storage) ReadStaged(id string) (Staged, error) {
	if !ValidStagedID(id) {
		return Staged{}, ErrNotFound
	}
	body, err := os.ReadFile(filepath.Join(s.Staging(id), stagedMeta))
	if err != nil {
		return Staged{}, ErrGone
	}
	var meta Staged
	if err := json.Unmarshal(body, &meta); err != nil {
		return Staged{}, ErrGone
	}
	if meta.Name == "" || meta.Size < 0 {
		return Staged{}, ErrGone
	}
	return meta, nil
}

// DropStaged removes one upload. It is idempotent: dropping what is already gone is success.
func (s *Storage) DropStaged(id string) error {
	if !ValidStagedID(id) {
		return ErrNotFound
	}
	err := os.RemoveAll(s.Staging(id))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}

// ExpireStaging deletes uploads older than ttl, and directories with no metadata older than orphan —
// an interrupted upload never got to write its own record. It returns how many it removed.
func (s *Storage) ExpireStaging(now int64, ttl, orphan time.Duration) int {
	entries, err := os.ReadDir(filepath.Join(s.root, ".staging"))
	if err != nil {
		return 0
	}
	removed := 0
	for _, entry := range entries {
		if !entry.IsDir() || !ValidStagedID(entry.Name()) {
			continue
		}
		dir := filepath.Join(s.root, ".staging", entry.Name())
		meta, readErr := s.ReadStaged(entry.Name())
		if readErr != nil {
			info, statErr := entry.Info()
			if statErr == nil && now-info.ModTime().Unix() > int64(orphan.Seconds()) {
				_ = os.RemoveAll(dir)
				removed++
			}
			continue
		}
		if now-meta.CreatedAt > int64(ttl.Seconds()) {
			_ = os.RemoveAll(dir)
			removed++
		}
	}
	return removed
}
