{
  "targets": [
    {
      "target_name": "libraw_native",
      "sources": [
        "src/addon.cpp",
        "src/libraw_decode.cpp"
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
      "libraries": [ "-lraw" ],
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
