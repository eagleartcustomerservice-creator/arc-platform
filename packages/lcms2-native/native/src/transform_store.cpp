#include "transform_store.hpp"

uint32_t TransformStore::create(TransformRecord rec) {
  std::lock_guard<std::mutex> lk(mu_);
  rec.id = nextId_++;
  map_.emplace(rec.id, std::move(rec));
  return rec.id;
}

TransformRecord* TransformStore::get(uint32_t id) {
  std::lock_guard<std::mutex> lk(mu_);
  auto it = map_.find(id);
  if (it == map_.end()) return nullptr;
  return &it->second;
}

bool TransformStore::free(uint32_t id) {
  std::lock_guard<std::mutex> lk(mu_);
  auto it = map_.find(id);
  if (it == map_.end()) return false;

  auto &rec = it->second;
  if (rec.xform) cmsDeleteTransform(rec.xform);
  if (rec.link) cmsCloseProfile(rec.link);
  if (rec.dst)  cmsCloseProfile(rec.dst);
  if (rec.src)  cmsCloseProfile(rec.src);

  map_.erase(it);
  return true;
}
