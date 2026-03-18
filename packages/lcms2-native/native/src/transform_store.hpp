#pragma once
#include <mutex>
#include <unordered_map>
#include <cstdint>
#include <vector>
#include <string>

#include <lcms2.h>

struct TransformRecord {
  uint32_t id = 0;
  cmsHPROFILE src = nullptr;
  cmsHPROFILE dst = nullptr;
  cmsHPROFILE link = nullptr;    // optional device-link
  cmsHTRANSFORM xform = nullptr;

  int outChannels = 0;
  std::string intentStr;
  bool bpc = false;
  std::string adaptationStr;
};

class TransformStore {
public:
  uint32_t create(TransformRecord rec);
  TransformRecord* get(uint32_t id);
  bool free(uint32_t id);

private:
  std::mutex mu_;
  uint32_t nextId_ = 1;
  std::unordered_map<uint32_t, TransformRecord> map_;
};
