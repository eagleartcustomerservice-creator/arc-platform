#pragma once
#include <vector>
#include <string>
#include <lcms2.h>

cmsHPROFILE openProfileFromBytes(const uint8_t* data, size_t len);
std::vector<uint8_t> saveProfileToBytes(cmsHPROFILE profile);

std::vector<uint8_t> createBuiltinProfileBytes(const std::string& kind);
