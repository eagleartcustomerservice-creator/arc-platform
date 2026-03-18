#include <napi.h>
#include "turbojpeg_encode.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
  exports.Set("encodeRgb8", Napi::Function::New(env, EncodeRgb8));
  return exports;
}

NODE_API_MODULE(turbojpeg_native, InitAll)
