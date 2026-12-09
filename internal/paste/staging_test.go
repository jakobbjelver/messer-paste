package paste

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func newTree(t *testing.T) *Storage {
	t.Helper()
	tree, err := NewStorage(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return tree
}

func TestNewStagingIsAHandle(t *testing.T) {
	tree := newTree(t)
	id, dir, err := tree.NewStaging()
	if err != nil {
		t.Fatal(err)
	}
	if !ValidStagedID(id) || len(id) != 16 {
		t.Fatalf("id = %q, want 16 hex characters", id)
	}
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		t.Fatalf("staging dir %q: %v", dir, err)
	}
	if ValidStagedID("not-an-id") || ValidStagedID("../escape") {
		t.Fatal("ValidStagedID accepts something it must not")
	}
}

func TestStagedRoundTripAndDrop(t *testing.T) {
	tree := newTree(t)
	id, dir, err := tree.NewStaging()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a.jpg"), []byte("bytes"), 0o644); err != nil {
		t.Fatal(err)
	}
	meta := Staged{ID: id, Name: "a.jpg", Mime: "image/jpeg", Size: 5, Width: 4, Height: 3, Origin: "efficient", CreatedAt: 100}
	if err := tree.WriteStaged(meta); err != nil {
		t.Fatal(err)
	}
	read, err := tree.ReadStaged(id)
	if err != nil {
		t.Fatal(err)
	}
	if read.Name != "a.jpg" || read.Size != 5 || read.Width != 4 || read.Origin != "efficient" {
		t.Fatalf("read = %+v, want the metadata that was written", read)
	}
	if path := tree.StagedPath(id, "a.jpg"); path != filepath.Join(dir, "a.jpg") {
		t.Fatalf("StagedPath = %q", path)
	}

	// A staging directory is not a paste: the archive must never list one.
	slugs, err := tree.Slugs()
	if err != nil {
		t.Fatal(err)
	}
	for _, slug := range slugs {
		if slug == id {
			t.Fatal("Slugs() listed a staging directory as a paste")
		}
	}

	if err := tree.DropStaged(id); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("staging dir survived the drop: %v", err)
	}
	if err := tree.DropStaged(id); err != nil {
		t.Fatalf("dropping what is already gone must be success: %v", err)
	}
	if _, err := tree.ReadStaged(id); err != ErrGone {
		t.Fatalf("read after drop = %v, want ErrGone", err)
	}
	if err := tree.DropStaged("../escape"); err != ErrNotFound {
		t.Fatalf("drop of a non-handle = %v, want ErrNotFound", err)
	}
}

func TestExpireStaging(t *testing.T) {
	tree := newTree(t)
	now := time.Now().Unix()

	expired, expiredDir, _ := tree.NewStaging()
	_ = tree.WriteStaged(Staged{ID: expired, Name: "old.jpg", Size: 1, CreatedAt: now - int64(25*time.Hour/time.Second)})
	fresh, freshDir, _ := tree.NewStaging()
	_ = tree.WriteStaged(Staged{ID: fresh, Name: "new.jpg", Size: 1, CreatedAt: now - int64(23*time.Hour/time.Second)})
	// An upload that died before writing its metadata is junk an hour later, not a day later.
	_, orphanDir, _ := tree.NewStaging()
	then := time.Now().Add(-2 * time.Hour)
	if err := os.Chtimes(orphanDir, then, then); err != nil {
		t.Fatal(err)
	}

	if removed := tree.ExpireStaging(now, 24*time.Hour, time.Hour); removed != 2 {
		t.Fatalf("removed = %d, want the expired upload and the orphan", removed)
	}
	for _, dir := range []string{expiredDir, orphanDir} {
		if _, err := os.Stat(dir); !os.IsNotExist(err) {
			t.Fatalf("%q survived the sweep", dir)
		}
	}
	if _, err := os.Stat(freshDir); err != nil {
		t.Fatalf("a 23 h upload was swept: %v", err)
	}
}
