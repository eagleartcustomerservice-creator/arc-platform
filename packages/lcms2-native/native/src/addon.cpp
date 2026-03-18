/**
 * @efos/lcms2-native — N-API addon entry point
 *
 * Exposes:
 *   createTransform(args)                    → { _id: number }
 *   freeTransform(handle)                    → void
 *   convertStripRGBF32ToPlanesF32(args)      → void (writes to pre-allocated planes)
 *   createBuiltinProfileBytes(kind)          → Uint8Array
 */

#include <napi.h>
#include <vector>
#include <string>
#include <stdexcept>

#include <lcms2.h>

#include "transform_store.hpp"
#include "profile_utils.hpp"

static TransformStore gStore;

static int intentFromString(const std::string& s) {
  if (s == "perceptual") return INTENT_PERCEPTUAL;
  if (s == "relative_colorimetric") return INTENT_RELATIVE_COLORIMETRIC;
  if (s == "absolute_colorimetric") return INTENT_ABSOLUTE_COLORIMETRIC;
  if (s == "saturation") return INTENT_SATURATION;
  throw std::runtime_error("intent_unsupported");
}

// NOTE: Adaptation handling: LCMS supports adaptation state via cmsSetAdaptationState (global).
// For OS-grade behavior, prefer Bradford at higher-level graph control.
// Here we accept the field but do not apply global state in this minimal skeleton.
static void validateAdaptation(const std::string& s) {
  if (s == "bradford" || s == "cat02" || s == "none") return;
  throw std::runtime_error("adaptation_unsupported");
}

// ── Channel count from profile colorspace ───────────────────────────────────

static int channelsOfProfile(cmsHPROFILE p) {
  if (!p) return 0;
  cmsColorSpaceSignature cs = cmsGetColorSpace(p);
  return (int)cmsChannelsOf(cs);
}

// ── createBuiltinProfileBytes ───────────────────────────────────────────────

Napi::Value createBuiltinProfileBytesWrapped(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) {
    Napi::TypeError::New(env, "kind must be string").ThrowAsJavaScriptException();
    return env.Null();
  }
  auto kind = info[0].As<Napi::String>().Utf8Value();
  try {
    auto bytes = createBuiltinProfileBytes(kind);
    auto out = Napi::Uint8Array::New(env, bytes.size());
    memcpy(out.Data(), bytes.data(), bytes.size());
    return out;
  } catch (const std::exception& e) {
    Napi::Error::New(env, e.what()).ThrowAsJavaScriptException();
    return env.Null();
  }
}

// ── createTransform ─────────────────────────────────────────────────────────

Napi::Value createTransformWrapped(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Napi::TypeError::New(env, "args must be object").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto args = info[0].As<Napi::Object>();

  auto srcBytes = args.Get("srcProfileBytes").As<Napi::Uint8Array>();
  auto dstBytes = args.Get("dstProfileBytes").As<Napi::Uint8Array>();

  std::string intentStr = args.Get("intent").As<Napi::String>().Utf8Value();
  bool bpc = args.Get("blackPointCompensation").As<Napi::Boolean>().Value();
  std::string adaptationStr = args.Get("adaptation").As<Napi::String>().Utf8Value();
  int outChannels = args.Get("outChannels").As<Napi::Number>().Int32Value();

  validateAdaptation(adaptationStr);

  Napi::Value linkVal = args.Get("deviceLinkBytes");

  cmsHPROFILE src = nullptr;
  cmsHPROFILE dst = nullptr;
  cmsHPROFILE link = nullptr;
  cmsHTRANSFORM xform = nullptr;

  try {
    src = openProfileFromBytes(srcBytes.Data(), srcBytes.ByteLength());
    dst = openProfileFromBytes(dstBytes.Data(), dstBytes.ByteLength());
    if (!src || !dst) throw std::runtime_error("profile_invalid");

    if (!linkVal.IsUndefined() && linkVal.IsTypedArray()) {
      auto linkBytes = linkVal.As<Napi::Uint8Array>();
      link = openProfileFromBytes(linkBytes.Data(), linkBytes.ByteLength());
      if (!link) throw std::runtime_error("device_link_invalid");
    }

    // ── Channel-count validation ──────────────────────────────────────────
    // OS-grade: never guess or allow mismatch between declared outChannels
    // and what the destination profile actually produces.
    const int dstCh = channelsOfProfile(dst);
    if (dstCh <= 0) throw std::runtime_error("dst_profile_colorspace_unknown");
    if (outChannels != dstCh) {
      throw std::runtime_error("cmm.channel_count_mismatch");
    }

    // Input: RGB float
    cmsUInt32Number inFmt = TYPE_RGB_FLT;

    // Output: N-channel float.
    // LCMS supports multi-channel formats via COLORSPACE_SH(n) and CHANNELS_SH(n).
    // Build a generic "N-channel float" format.
    cmsUInt32Number outFmt = (cmsUInt32Number)(TYPE_FLOAT | CHANNELS_SH(outChannels) | BYTES_SH(0));

    int intent = intentFromString(intentStr);

    cmsUInt32Number flags = 0;
    if (bpc) flags |= cmsFLAGS_BLACKPOINTCOMPENSATION;

    // ── Build transform ───────────────────────────────────────────────────
    if (link) {
      // Multiprofile chain: src -> link -> dst
      // The link profile is typically a device-link (RGB->CMYK etc),
      // but LCMS treats it as a normal profile in the chain.
      cmsHPROFILE chain[3] = { src, link, dst };
      xform = cmsCreateMultiprofileTransform(chain, 3, inFmt, outFmt, intent, flags);
    } else {
      // Direct src -> dst transform
      xform = cmsCreateTransform(src, inFmt, dst, outFmt, intent, flags);
    }
    if (!xform) throw std::runtime_error("transform_build_failed");

    TransformRecord rec;
    rec.src = src; rec.dst = dst; rec.link = link; rec.xform = xform;
    rec.outChannels = outChannels;
    rec.intentStr = intentStr;
    rec.bpc = bpc;
    rec.adaptationStr = adaptationStr;

    uint32_t id = gStore.create(std::move(rec));

    Napi::Object h = Napi::Object::New(env);
    h.Set("_id", Napi::Number::New(env, id));
    return h;

  } catch (const std::exception& e) {
    if (xform) cmsDeleteTransform(xform);
    if (link) cmsCloseProfile(link);
    if (dst) cmsCloseProfile(dst);
    if (src) cmsCloseProfile(src);
    Napi::Error::New(env, e.what()).ThrowAsJavaScriptException();
    return env.Null();
  }
}

// ── freeTransform ───────────────────────────────────────────────────────────

Napi::Value freeTransformWrapped(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Napi::TypeError::New(env, "handle must be object").ThrowAsJavaScriptException();
    return env.Null();
  }
  auto h = info[0].As<Napi::Object>();
  uint32_t id = h.Get("_id").As<Napi::Number>().Uint32Value();
  gStore.free(id);
  return env.Undefined();
}

// ── convertStripRGBF32ToPlanesF32 ───────────────────────────────────────────

Napi::Value convertStripRGBF32ToPlanesF32Wrapped(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) {
    Napi::TypeError::New(env, "args must be object").ThrowAsJavaScriptException();
    return env.Null();
  }
  auto args = info[0].As<Napi::Object>();

  auto hObj = args.Get("h").As<Napi::Object>();
  uint32_t id = hObj.Get("_id").As<Napi::Number>().Uint32Value();

  int w = args.Get("w").As<Napi::Number>().Int32Value();
  int hPx = args.Get("hPx").As<Napi::Number>().Int32Value();

  auto rgb = args.Get("rgbF32").As<Napi::Float32Array>();

  auto rec = gStore.get(id);
  if (!rec || !rec->xform) {
    Napi::Error::New(env, "transform_not_found").ThrowAsJavaScriptException();
    return env.Null();
  }

  const size_t pixels = (size_t)w * (size_t)hPx;
  const size_t rgbExpected = pixels * 3;
  if (rgb.ElementLength() != rgbExpected) {
    Napi::Error::New(env, "rgb_length_mismatch").ThrowAsJavaScriptException();
    return env.Null();
  }

  // ── Fast-path A: interleaved output (zero-copy) ─────────────────────────
  // If outInterleavedF32 is provided, write LCMS output directly into the
  // user-provided Float32Array. Optionally scatter to planar outputs too.
  Napi::Value outInterVal = args.Get("outInterleavedF32");
  bool hasInter = (!outInterVal.IsUndefined() && outInterVal.IsTypedArray());

  if (hasInter) {
    auto outInter = outInterVal.As<Napi::Float32Array>();
    float* outInterPtr = outInter.Data();
    size_t outInterLen = outInter.ElementLength();
    const size_t needed = pixels * (size_t)rec->outChannels;
    if (outInterLen != needed) {
      Napi::Error::New(env, "out_interleaved_length_mismatch").ThrowAsJavaScriptException();
      return env.Null();
    }

    // Do transform directly into user buffer (zero-copy)
    cmsDoTransform(rec->xform, rgb.Data(), outInterPtr, (cmsUInt32Number)pixels);

    // If planar outputs are also requested, scatter from the interleaved buffer
    Napi::Value planesVal = args.Get("outPlanesF32");
    if (!planesVal.IsUndefined() && planesVal.IsArray()) {
      auto outJs = planesVal.As<Napi::Array>();
      if ((int)outJs.Length() != rec->outChannels) {
        Napi::Error::New(env, "out_planes_count_mismatch").ThrowAsJavaScriptException();
        return env.Null();
      }
      for (int c = 0; c < rec->outChannels; c++) {
        auto plane = outJs.Get((uint32_t)c).As<Napi::Float32Array>();
        if (plane.ElementLength() != pixels) {
          Napi::Error::New(env, "out_plane_length_mismatch").ThrowAsJavaScriptException();
          return env.Null();
        }
        float* dst = plane.Data();
        for (size_t i = 0; i < pixels; i++) {
          dst[i] = outInterPtr[i * (size_t)rec->outChannels + (size_t)c];
        }
      }
    }

    return env.Undefined();
  }

  // ── Fast-path B: planar output (current behavior) ───────────────────────
  // No interleaved buffer provided — allocate internal temp, transform,
  // then scatter to per-channel planes.
  Napi::Value outArr = args.Get("outPlanesF32");
  if (!outArr.IsArray()) {
    Napi::TypeError::New(env, "must provide outInterleavedF32 or outPlanesF32").ThrowAsJavaScriptException();
    return env.Null();
  }
  auto outJs = outArr.As<Napi::Array>();
  if ((int)outJs.Length() != rec->outChannels) {
    Napi::Error::New(env, "out_planes_count_mismatch").ThrowAsJavaScriptException();
    return env.Null();
  }

  // Allocate interleaved output buffer (pixels * N)
  std::vector<float> outInterleaved(pixels * (size_t)rec->outChannels);

  // LCMS transform: in RGB float -> out N-channel float
  cmsDoTransform(rec->xform, rgb.Data(), outInterleaved.data(), (cmsUInt32Number)pixels);

  // Scatter to planar outputs
  for (int c = 0; c < rec->outChannels; c++) {
    auto plane = outJs.Get((uint32_t)c).As<Napi::Float32Array>();
    if (plane.ElementLength() != pixels) {
      Napi::Error::New(env, "out_plane_length_mismatch").ThrowAsJavaScriptException();
      return env.Null();
    }
    float* dst = plane.Data();
    for (size_t i = 0; i < pixels; i++) {
      dst[i] = outInterleaved[i * (size_t)rec->outChannels + (size_t)c];
    }
  }

  return env.Undefined();
}

// ── Module init ─────────────────────────────────────────────────────────────

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("createTransform", Napi::Function::New(env, createTransformWrapped));
  exports.Set("freeTransform", Napi::Function::New(env, freeTransformWrapped));
  exports.Set("convertStripRGBF32ToPlanesF32", Napi::Function::New(env, convertStripRGBF32ToPlanesF32Wrapped));
  exports.Set("createBuiltinProfileBytes", Napi::Function::New(env, createBuiltinProfileBytesWrapped));
  return exports;
}

NODE_API_MODULE(efos_lcms2_native, Init)
