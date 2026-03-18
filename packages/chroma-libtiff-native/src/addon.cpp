#include <napi.h>
#include "tiff_write.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
  exports.Set("writeTiff16", Napi::Function::New(env, WriteTiff16ToMemory));
  return exports;
}

NODE_API_MODULE(libtiff_native, InitAll)
