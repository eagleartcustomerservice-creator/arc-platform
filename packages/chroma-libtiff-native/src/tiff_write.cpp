#include "tiff_write.h"
#include <tiffio.h>
#include <vector>
#include <cstring>
#include <cstdio>

static void Throw(Napi::Env env, const char* msg) {
  Napi::Error::New(env, msg).ThrowAsJavaScriptException();
}

struct MemTiff {
  std::vector<uint8_t> buf;
  toff_t pos = 0;
};

static tmsize_t memRead(thandle_t, void*, tmsize_t) { return 0; }

static tmsize_t memWrite(thandle_t h, void* data, tmsize_t size) {
  MemTiff* m = static_cast<MemTiff*>(h);
  size_t need = static_cast<size_t>(m->pos) + static_cast<size_t>(size);
  if (m->buf.size() < need) m->buf.resize(need);
  std::memcpy(m->buf.data() + m->pos, data, static_cast<size_t>(size));
  m->pos += static_cast<toff_t>(size);
  return size;
}

static toff_t memSeek(thandle_t h, toff_t off, int whence) {
  MemTiff* m = static_cast<MemTiff*>(h);
  if (whence == SEEK_SET) m->pos = off;
  else if (whence == SEEK_CUR) m->pos += off;
  else if (whence == SEEK_END) m->pos = static_cast<toff_t>(m->buf.size()) + off;
  return m->pos;
}

static int memClose(thandle_t) { return 0; }

static toff_t memSize(thandle_t h) {
  return static_cast<toff_t>(static_cast<MemTiff*>(h)->buf.size());
}

static int memMap(thandle_t, void**, toff_t*) { return 0; }

static void memUnmap(thandle_t, void*, toff_t) {}

Napi::Value WriteTiff16ToMemory(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Throw(env, "writeTiff16({rgb16,width,height,iccBytes?,dpi?}) required");
    return env.Null();
  }

  Napi::Object o = info[0].As<Napi::Object>();
  Napi::Buffer<uint8_t> rgb16 = o.Get("rgb16").As<Napi::Buffer<uint8_t>>();
  int width = o.Get("width").As<Napi::Number>().Int32Value();
  int height = o.Get("height").As<Napi::Number>().Int32Value();
  int dpi = o.Has("dpi") ? o.Get("dpi").As<Napi::Number>().Int32Value() : 300;

  const uint8_t* iccData = nullptr;
  size_t iccLen = 0;
  if (o.Has("iccBytes") && o.Get("iccBytes").IsBuffer()) {
    Napi::Buffer<uint8_t> icc = o.Get("iccBytes").As<Napi::Buffer<uint8_t>>();
    iccData = icc.Data();
    iccLen = icc.Length();
  }

  if (width <= 0 || height <= 0) {
    Throw(env, "invalid width/height");
    return env.Null();
  }

  size_t expected = static_cast<size_t>(width) * static_cast<size_t>(height) * 3u * 2u;
  if (rgb16.Length() != expected) {
    Throw(env, "rgb16 length mismatch");
    return env.Null();
  }

  MemTiff mem;
  TIFF* tif = TIFFClientOpen(
    "mem.tif", "w",
    static_cast<thandle_t>(&mem),
    memRead, memWrite, memSeek, memClose, memSize, memMap, memUnmap
  );
  if (!tif) {
    Throw(env, "TIFFClientOpen failed");
    return env.Null();
  }

  TIFFSetField(tif, TIFFTAG_IMAGEWIDTH, width);
  TIFFSetField(tif, TIFFTAG_IMAGELENGTH, height);
  TIFFSetField(tif, TIFFTAG_SAMPLESPERPIXEL, 3);
  TIFFSetField(tif, TIFFTAG_BITSPERSAMPLE, 16);
  TIFFSetField(tif, TIFFTAG_ORIENTATION, ORIENTATION_TOPLEFT);
  TIFFSetField(tif, TIFFTAG_PLANARCONFIG, PLANARCONFIG_CONTIG);
  TIFFSetField(tif, TIFFTAG_PHOTOMETRIC, PHOTOMETRIC_RGB);
  TIFFSetField(tif, TIFFTAG_COMPRESSION, COMPRESSION_NONE);

  TIFFSetField(tif, TIFFTAG_RESOLUTIONUNIT, RESUNIT_INCH);
  TIFFSetField(tif, TIFFTAG_XRESOLUTION, static_cast<float>(dpi));
  TIFFSetField(tif, TIFFTAG_YRESOLUTION, static_cast<float>(dpi));

  if (iccData && iccLen > 0) {
    TIFFSetField(tif, TIFFTAG_ICCPROFILE, static_cast<uint32_t>(iccLen), const_cast<uint8_t*>(iccData));
  }

  const uint8_t* p = rgb16.Data();
  tmsize_t scanlineBytes = static_cast<tmsize_t>(width) * 3 * 2;
  for (int y = 0; y < height; y++) {
    if (TIFFWriteScanline(tif, const_cast<uint8_t*>(p + static_cast<size_t>(y) * static_cast<size_t>(scanlineBytes)), y, 0) < 0) {
      TIFFClose(tif);
      Throw(env, "TIFFWriteScanline failed");
      return env.Null();
    }
  }

  TIFFClose(tif);

  Napi::Buffer<uint8_t> out = Napi::Buffer<uint8_t>::Copy(env, mem.buf.data(), mem.buf.size());
  return out;
}
