{
  "targets": [
    {
      "target_name": "turbojpeg_native",
      "sources": [
        "src/addon.cpp",
        "src/turbojpeg_encode.cpp"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")"
      ],
      "dependencies": [
        "<!(node -p \"require('node-addon-api').gyp\")"
      ],
      "cflags_cc!": [ "-fno-exceptions" ],
      "cflags_cc": [ "-std=c++17" ],
      "defines": [ "NAPI_CPP_EXCEPTIONS" ],
      "libraries": [ "-lturbojpeg" ],
      "xcode_settings": {
        "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
        "CLANG_CXX_LIBRARY": "libc++"
      },
      "conditions": [
        [ "OS==\"mac\"", {
          "include_dirs+": [ "/opt/homebrew/include", "/usr/local/include" ],
          "libraries+": [ "-L/opt/homebrew/lib", "-L/usr/local/lib" ]
        }]
      ]
    }
  ]
}
