const std = @import("std");
const allocator = std.heap.WasmAllocator;

export fn alloc(len: usize) ?[*]u8 {
    const ptr = allocator.vtable
        .alloc(undefined, len, .of(u64), @returnAddress()) orelse return null;
    return @ptrCast(@alignCast(ptr));
}

export fn free(ptr: [*]u8, len: usize) void {
    allocator.vtable.free(undefined, ptr[0..len], .of(u64), @returnAddress());
}
