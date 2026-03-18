#include "profile_utils.hpp"
#include <stdexcept>

cmsHPROFILE openProfileFromBytes(const uint8_t* data, size_t len) {
  if (!data || len == 0) return nullptr;
  return cmsOpenProfileFromMem(data, (cmsUInt32Number)len);
}

std::vector<uint8_t> saveProfileToBytes(cmsHPROFILE profile) {
  cmsUInt32Number size = 0;
  if (!cmsSaveProfileToMem(profile, nullptr, &size) || size == 0) {
    throw std::runtime_error("lcms_save_profile_failed");
  }
  std::vector<uint8_t> out(size);
  if (!cmsSaveProfileToMem(profile, out.data(), &size)) {
    throw std::runtime_error("lcms_save_profile_failed");
  }
  out.resize(size);
  return out;
}

std::vector<uint8_t> createBuiltinProfileBytes(const std::string& kind) {
  cmsHPROFILE p = nullptr;

  if (kind == "sRGB") {
    p = cmsCreate_sRGBProfile();
  } else if (kind == "LabD50") {
    p = cmsCreateLab4Profile(nullptr); // D50 by default
  } else if (kind == "Gray22") {
    cmsToneCurve* curve = cmsBuildGamma(nullptr, 2.2);
    p = cmsCreateGrayProfile(cmsD50_xyY(), curve);
    cmsFreeToneCurve(curve);
  } else {
    throw std::runtime_error("builtin_profile_kind_unsupported");
  }

  if (!p) throw std::runtime_error("builtin_profile_create_failed");
  auto bytes = saveProfileToBytes(p);
  cmsCloseProfile(p);
  return bytes;
}
