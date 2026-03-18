#include <napi.h>
#include "lcms_convert.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
  exports.Set("convertRgb16", Napi::Function::New(env, ConvertRgb16));
  return exports;
}

NODE_API_MODULE(lcms2_native, InitAll)

