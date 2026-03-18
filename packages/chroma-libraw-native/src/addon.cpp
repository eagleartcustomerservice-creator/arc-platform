#include <napi.h>
#include "libraw_decode.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
  exports.Set("decode", Napi::Function::New(env, DecodeRaw));
  return exports;
}

NODE_API_MODULE(libraw_native, InitAll)

