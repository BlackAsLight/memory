interface WasmExport {
  memory: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  alloc(len: number): number;
  free(ptr: number, len: number): void;
}

const wasm = (await WebAssembly
  .instantiateStreaming(fetch(new URL("./mod.wasm", import.meta.url))))
  .instance
  .exports as unknown as WasmExport;

export const memory: WebAssembly.Memory = wasm.memory;
export const __stack_pointer: WebAssembly.Global = wasm.__stack_pointer;
export const alloc: (len: number) => number = wasm.alloc;
export const free: (ptr: number, len: number) => void = wasm.free;
