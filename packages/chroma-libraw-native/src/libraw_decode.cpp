#include "libraw_decode.h"
#include <libraw/libraw.h>
#include <string>

static void ThrowIf(int rc, Napi::Env env, const char* msg) {
  if (rc != LIBRAW_SUCCESS) {
    std::string text = std::string(msg) + ": " + libraw_strerror(rc);
    Napi::Error::New(env, text).ThrowAsJavaScriptException();
  }
}

Napi::Value DecodeRaw(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();

  if (info.Length() < 1 || !info[0].IsBuffer()) {
    Napi::TypeError::New(env, "decode(buffer, options?) requires Buffer").ThrowAsJavaScriptException();
    return env.Null();
  }

  Napi::Buffer<uint8_t> buf = info[0].As<Napi::Buffer<uint8_t>>();

  int outputColor = 1;
  int useCameraWb = 1;
  int noAutoBright = 1;

  if (info.Length() >= 2 && info[1].IsObject()) {
    Napi::Object opt = info[1].As<Napi::Object>();
    if (opt.Has("output_color")) outputColor = opt.Get("output_color").As<Napi::Number>().Int32Value();
    if (opt.Has("use_camera_wb")) useCameraWb = opt.Get("use_camera_wb").As<Napi::Boolean>().Value() ? 1 : 0;
    if (opt.Has("no_auto_bright")) noAutoBright = opt.Get("no_auto_bright").As<Napi::Boolean>().Value() ? 1 : 0;
  }

  LibRaw raw;
  raw.imgdata.params.output_bps = 16;
  raw.imgdata.params.output_color = outputColor;
  raw.imgdata.params.use_camera_wb = useCameraWb;
  raw.imgdata.params.no_auto_bright = noAutoBright;
  raw.imgdata.params.gamm[0] = 1.0;
  raw.imgdata.params.gamm[1] = 1.0;

  int rc = raw.open_buffer(buf.Data(), buf.Length());
  ThrowIf(rc, env, "open_buffer");
  if (env.IsExceptionPending()) return env.Null();

  rc = raw.unpack();
  ThrowIf(rc, env, "unpack");
  if (env.IsExceptionPending()) return env.Null();

  rc = raw.dcraw_process();
  ThrowIf(rc, env, "dcraw_process");
  if (env.IsExceptionPending()) return env.Null();

  libraw_processed_image_t* img = raw.dcraw_make_mem_image(&rc);
  ThrowIf(rc, env, "dcraw_make_mem_image");
  if (env.IsExceptionPending()) return env.Null();

  int width = img->width;
  int height = img->height;
  int colors = img->colors;
  int bps = img->bits;
  if (colors != 3 || bps != 16) {
    raw.dcraw_clear_mem(img);
    Napi::Error::New(env, "Unexpected processed image format (expected RGB 16-bit)").ThrowAsJavaScriptException();
    return env.Null();
  }

  size_t dataLen = img->data_size;
  Napi::Buffer<uint8_t> out = Napi::Buffer<uint8_t>::Copy(env, img->data, dataLen);

  Napi::Object metadata = Napi::Object::New(env);
  metadata.Set("make", Napi::String::New(env, raw.imgdata.idata.make));
  metadata.Set("model", Napi::String::New(env, raw.imgdata.idata.model));
  metadata.Set("iso_speed", Napi::Number::New(env, raw.imgdata.other.iso_speed));
  metadata.Set("shutter", Napi::Number::New(env, raw.imgdata.other.shutter));
  metadata.Set("aperture", Napi::Number::New(env, raw.imgdata.other.aperture));
  metadata.Set("cam_mul_r", Napi::Number::New(env, raw.imgdata.color.cam_mul[0]));
  metadata.Set("cam_mul_g", Napi::Number::New(env, raw.imgdata.color.cam_mul[1]));
  metadata.Set("cam_mul_b", Napi::Number::New(env, raw.imgdata.color.cam_mul[2]));
  metadata.Set("cam_mul_g2", Napi::Number::New(env, raw.imgdata.color.cam_mul[3]));
  metadata.Set("pre_mul_r", Napi::Number::New(env, raw.imgdata.color.pre_mul[0]));
  metadata.Set("pre_mul_g", Napi::Number::New(env, raw.imgdata.color.pre_mul[1]));
  metadata.Set("pre_mul_b", Napi::Number::New(env, raw.imgdata.color.pre_mul[2]));
  metadata.Set("pre_mul_g2", Napi::Number::New(env, raw.imgdata.color.pre_mul[3]));

  raw.dcraw_clear_mem(img);

  Napi::Object res = Napi::Object::New(env);
  res.Set("width", Napi::Number::New(env, width));
  res.Set("height", Napi::Number::New(env, height));
  res.Set("rgb16", out);
  res.Set("metadata", metadata);

  return res;
}
