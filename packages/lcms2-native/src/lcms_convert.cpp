#include "lcms_convert.h"
#include <lcms2.h>
#include <string>

static void Throw(Napi::Env env, const char* msg) {
  Napi::Error::New(env, msg).ThrowAsJavaScriptException();
}

static int IntentFromString(const std::string& s) {
  if (s == "perceptual") return INTENT_PERCEPTUAL;
  if (s == "relative_colorimetric") return INTENT_RELATIVE_COLORIMETRIC;
  if (s == "absolute_colorimetric") return INTENT_ABSOLUTE_COLORIMETRIC;
  if (s == "saturation") return INTENT_SATURATION;
  return INTENT_RELATIVE_COLORIMETRIC;
}

Napi::Value ConvertRgb16(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Throw(env, "convertRgb16({rgb16,width,height,srcIccBytes,dstIccBytes,intent,blackPointComp}) required");
    return env.Null();
  }

  Napi::Object o = info[0].As<Napi::Object>();
  Napi::Buffer<uint8_t> rgb16 = o.Get("rgb16").As<Napi::Buffer<uint8_t>>();
  int width = o.Get("width").As<Napi::Number>().Int32Value();
  int height = o.Get("height").As<Napi::Number>().Int32Value();
  Napi::Buffer<uint8_t> srcIcc = o.Get("srcIccBytes").As<Napi::Buffer<uint8_t>>();
  Napi::Buffer<uint8_t> dstIcc = o.Get("dstIccBytes").As<Napi::Buffer<uint8_t>>();

  std::string intentStr = "relative_colorimetric";
  bool bpc = true;
  if (o.Has("intent")) intentStr = o.Get("intent").As<Napi::String>().Utf8Value();
  if (o.Has("blackPointComp")) bpc = o.Get("blackPointComp").As<Napi::Boolean>().Value();

  size_t expected = (size_t)width * (size_t)height * 3u * 2u;
  if (rgb16.Length() != expected) {
    Throw(env, "rgb16 length mismatch");
    return env.Null();
  }

  cmsHPROFILE hSrc = cmsOpenProfileFromMem(srcIcc.Data(), (cmsUInt32Number)srcIcc.Length());
  cmsHPROFILE hDst = cmsOpenProfileFromMem(dstIcc.Data(), (cmsUInt32Number)dstIcc.Length());
  if (!hSrc || !hDst) {
    if (hSrc) cmsCloseProfile(hSrc);
    if (hDst) cmsCloseProfile(hDst);
    Throw(env, "Failed to open ICC profiles");
    return env.Null();
  }

  int intent = IntentFromString(intentStr);
  cmsUInt32Number flags = 0;
  if (bpc) flags |= cmsFLAGS_BLACKPOINTCOMPENSATION;

  cmsUInt32Number inFmt = TYPE_RGB_16;
  cmsUInt32Number outFmt = TYPE_RGB_16;

  cmsHTRANSFORM xform = cmsCreateTransform(hSrc, inFmt, hDst, outFmt, intent, flags);
  cmsCloseProfile(hSrc);
  cmsCloseProfile(hDst);
  if (!xform) {
    Throw(env, "Failed to create LCMS transform");
    return env.Null();
  }

  Napi::Buffer<uint8_t> out = Napi::Buffer<uint8_t>::New(env, expected);
  cmsDoTransform(xform, rgb16.Data(), out.Data(), (cmsUInt32Number)(width * height));
  cmsDeleteTransform(xform);

  return out;
}

