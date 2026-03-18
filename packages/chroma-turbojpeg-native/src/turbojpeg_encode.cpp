#include "turbojpeg_encode.h"
#include <turbojpeg.h>

static void Throw(Napi::Env env, const char* msg) {
  Napi::Error::New(env, msg).ThrowAsJavaScriptException();
}

Napi::Value EncodeRgb8(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Throw(env, "encodeRgb8({rgb8,width,height,quality}) required");
    return env.Null();
  }

  Napi::Object o = info[0].As<Napi::Object>();
  Napi::Buffer<uint8_t> rgb8 = o.Get("rgb8").As<Napi::Buffer<uint8_t>>();
  int width = o.Get("width").As<Napi::Number>().Int32Value();
  int height = o.Get("height").As<Napi::Number>().Int32Value();
  int quality = o.Has("quality") ? o.Get("quality").As<Napi::Number>().Int32Value() : 85;

  if (width <= 0 || height <= 0) {
    Throw(env, "invalid width/height");
    return env.Null();
  }
  if (quality < 1) quality = 1;
  if (quality > 100) quality = 100;

  size_t expected = static_cast<size_t>(width) * static_cast<size_t>(height) * 3u;
  if (rgb8.Length() != expected) {
    Throw(env, "rgb8 length mismatch");
    return env.Null();
  }

  tjhandle h = tjInitCompress();
  if (!h) {
    Throw(env, "tjInitCompress failed");
    return env.Null();
  }

  unsigned char* jpegBuf = nullptr;
  unsigned long jpegSize = 0;

  int rc = tjCompress2(
    h,
    rgb8.Data(),
    width,
    width * 3,
    height,
    TJPF_RGB,
    &jpegBuf,
    &jpegSize,
    TJSAMP_420,
    quality,
    TJFLAG_FASTDCT
  );

  tjDestroy(h);

  if (rc != 0) {
    if (jpegBuf) tjFree(jpegBuf);
    Throw(env, tjGetErrorStr());
    return env.Null();
  }

  Napi::Buffer<uint8_t> out = Napi::Buffer<uint8_t>::Copy(env, jpegBuf, jpegSize);
  tjFree(jpegBuf);
  return out;
}
