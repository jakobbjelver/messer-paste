package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func stageFile(t *testing.T, ts *httptest.Server, name string, data []byte) stagedDTO {
	t.Helper()
	body, contentType := form(t, nil, name, data)
	res, err := http.Post(ts.URL+api+"/uploads", contentType, body)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		raw, _ := io.ReadAll(res.Body)
		t.Fatalf("stage = %d %s", res.StatusCode, raw)
	}
	var out stagedDTO
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func postStaged(t *testing.T, ts *httptest.Server, ids ...string) (*http.Response, []byte) {
	t.Helper()
	body, contentType := form(t, map[string]string{
		"text":   "staged probe",
		"upload": strings.Join(ids, ","),
	}, "", nil)
	res, err := http.Post(ts.URL+api+"/pastes", contentType, body)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	return res, raw
}

// A staged upload is measured from the bytes that landed, and it belongs to no paste until one names
// it — the whole point of the split is that the paste request carries no bytes at all.
func TestStageUploadThenCreate(t *testing.T) {
	ts := newServer(t)
	blob := bytes.Repeat([]byte("j"), 4096)
	staged := stageFile(t, ts, "note.jpg", blob)
	if len(staged.ID) != 16 || staged.Name != "note.jpg" || staged.Size != int64(len(blob)) {
		t.Fatalf("staged = %+v, want a 16-byte id and the measured size", staged)
	}

	res, raw := postStaged(t, ts, staged.ID)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("create from staged = %d %s", res.StatusCode, raw)
	}
	var p pasteDTO
	if err := json.Unmarshal(raw, &p); err != nil {
		t.Fatal(err)
	}
	if p.FileCount != 1 || p.FileBytes != int64(len(blob)) || len(p.Files) != 1 {
		t.Fatalf("paste = %+v, want one file of %d bytes", p, len(blob))
	}
	if p.Files[0].Name != "note.jpg" {
		t.Fatalf("file = %+v, want the staged name", p.Files[0])
	}

	// The hopper's copy is finished with once the paste owns the bytes: the same id is gone, and the
	// sentence says what to do about it.
	res, raw = postStaged(t, ts, staged.ID)
	if res.StatusCode != http.StatusGone {
		t.Fatalf("reuse = %d %s, want 410", res.StatusCode, raw)
	}
	var failure errorDTO
	if err := json.Unmarshal(raw, &failure); err != nil {
		t.Fatal(err)
	}
	if failure.Error.Code != "E_UPLOAD_GONE" {
		t.Fatalf("code = %q, want E_UPLOAD_GONE", failure.Error.Code)
	}
}

func TestStageUploadCarriesOrigin(t *testing.T) {
	ts := newServer(t)
	body, contentType := form(t, map[string]string{"origin": "efficient"}, "photo.jpg", bytes.Repeat([]byte("x"), 2048))
	res, err := http.Post(ts.URL+api+"/uploads", contentType, body)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		raw, _ := io.ReadAll(res.Body)
		t.Fatalf("stage = %d %s", res.StatusCode, raw)
	}
	var staged stagedDTO
	if err := json.NewDecoder(res.Body).Decode(&staged); err != nil {
		t.Fatal(err)
	}
	if staged.Origin != "efficient" {
		t.Fatalf("origin = %q, want efficient", staged.Origin)
	}
}

func TestStageUploadRejectsTwoFiles(t *testing.T) {
	ts := newServer(t)
	buffer := &bytes.Buffer{}
	writer := multipart.NewWriter(buffer)
	for _, name := range []string{"a.txt", "b.txt"} {
		part, err := writer.CreateFormFile("file", name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write([]byte("x")); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	res, err := http.Post(ts.URL+api+"/uploads", writer.FormDataContentType(), buffer)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("two files = %d, want 400", res.StatusCode)
	}
}

// A body that stops mid-part is a cut connection. It used to answer 400 E_INVALID ("That request is
// not valid"), which sent the diagnosis looking for a malformed request that never existed.
func TestTruncatedBodyAnswersUploadCut(t *testing.T) {
	ts := newServer(t)
	full, contentType := form(t, nil, "big.jpg", bytes.Repeat([]byte("z"), 64<<10))
	truncated := full.Bytes()[:full.Len()/2]
	res, err := http.Post(ts.URL+api+"/pastes", contentType, bytes.NewReader(truncated))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusRequestTimeout {
		t.Fatalf("truncated = %d %s, want 408", res.StatusCode, raw)
	}
	var failure errorDTO
	if err := json.Unmarshal(raw, &failure); err != nil {
		t.Fatal(err)
	}
	if failure.Error.Code != "E_UPLOAD_CUT" {
		t.Fatalf("code = %q, want E_UPLOAD_CUT", failure.Error.Code)
	}
}

// Nothing about a staged upload is taken from the client: an id that does not look like an id is a
// malformed request, not a lookup.
func TestStagedIDMustBeAHandle(t *testing.T) {
	ts := newServer(t)
	res, raw := postStaged(t, ts, "../../state")
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("bad id = %d %s, want 400", res.StatusCode, raw)
	}
}
