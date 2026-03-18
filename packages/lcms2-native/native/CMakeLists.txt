cmake_minimum_required(VERSION 3.20)
project(efos_lcms2_native CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# cmake-js provides NODE_INCLUDE_DIRS, NODE_LIBRARIES, etc.
# node-addon-api headers:
execute_process(
  COMMAND node -p "require('node-addon-api').include"
  WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}/..
  OUTPUT_VARIABLE NODE_ADDON_API_DIR
)
string(REPLACE "\n" "" NODE_ADDON_API_DIR ${NODE_ADDON_API_DIR})
string(REPLACE "\"" "" NODE_ADDON_API_DIR ${NODE_ADDON_API_DIR})

include_directories(${NODE_ADDON_API_DIR})

add_definitions(-DNAPI_VERSION=8)

# ---- LCMS2 detection ----
# Option 1: vendored
set(VENDORED_LCMS2_DIR ${CMAKE_SOURCE_DIR}/third_party/lcms2)
if (EXISTS "${VENDORED_LCMS2_DIR}/include/lcms2.h")
  message(STATUS "Using vendored lcms2 at ${VENDORED_LCMS2_DIR}")
  include_directories(${VENDORED_LCMS2_DIR}/include)
  add_subdirectory(${VENDORED_LCMS2_DIR} lcms2_build)
  set(LCMS2_LIB lcms2)
else()
  message(STATUS "Using system lcms2 (pkg-config / find)")
  find_package(PkgConfig)
  if (PKG_CONFIG_FOUND)
    pkg_check_modules(LCMS2 REQUIRED lcms2)
    include_directories(${LCMS2_INCLUDE_DIRS})
    link_directories(${LCMS2_LIBRARY_DIRS})
    set(LCMS2_LIB ${LCMS2_LIBRARIES})
  else()
    find_path(LCMS2_INCLUDE_DIR lcms2.h)
    find_library(LCMS2_LIBRARY NAMES lcms2)
    include_directories(${LCMS2_INCLUDE_DIR})
    set(LCMS2_LIB ${LCMS2_LIBRARY})
  endif()
endif()

# ---- Addon target ----
add_library(efos_lcms2_native SHARED
  src/addon.cpp
  src/transform_store.cpp
  src/profile_utils.cpp
)

set_target_properties(efos_lcms2_native PROPERTIES PREFIX "" SUFFIX ".node")

# Node + LCMS2
target_link_libraries(efos_lcms2_native ${LCMS2_LIB})

# On macOS you may need:
# set_target_properties(efos_lcms2_native PROPERTIES LINK_FLAGS "-undefined dynamic_lookup")
