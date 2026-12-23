# @doctor/memory

A WebAssembly heap allocator and dynamic library loader. Libraries you load
share one memory, heap and stack, so you can pass pointers between them and
JavaScript without copying.

- **Small:** the allocator is Zig's `WasmAllocator`, under 1 KB of Wasm.
- **Dynamic linking:** load position independent `.wasm` libraries at runtime.
- **Typed:** written in TypeScript, with no runtime dependencies.

Refer to [zig_base64](https://github.com/BlackAsLight/zig_base64) for an example
of how this repo can be used.

## Notice

1. The module loads `mod.wasm` with
   `fetch(new URL("./mod.wasm", import.meta.url))` and uses top-level `await`.
   Be aware that not all environments support `fetch`, `import.meta.url` and
   top-level `await.`
2. The `dylink.0` format is currently considered unstable and may change in
   future versions of LLVM. To avoid potential compatibility issues or build
   failures, it is recommended that you use a consistent, pinned version of LLVM
   when compiling this project. Future LLVM versions may introduce breaking
   changes to the `dylink.0` format or its handling. As such, compatibility with
   this repository is not guaranteed across different LLVM versions.
3. Calling `alloc` can grow `memory`, which detaches the old `ArrayBuffer`.
4. Libraries cannot be unloaded. As such, their static data is never freed.
5. The type argument of `instantiateStreaming` is not checked at runtime.
6. The loader does not resolve symbols between libraries. Pass functions in
   through `imports`.

## Build

You will need [Zig](https://ziglang.org/) 0.17.1, Node.js, and `wasm-opt` from
[Binaryen](https://github.com/WebAssembly/binaryen) on your `PATH`.

```sh
npm i
zig build
```

This type checks the TypeScript and writes out the finished files to `zig-out/`.
