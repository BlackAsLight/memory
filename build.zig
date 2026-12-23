const std = @import("std");

pub fn build(b: *std.Build) void {
    const typecheck = b.addSystemCommand(&.{ "npx", "tsc", "--pretty" });

    const wasm = b.addExecutable(.{
        .name = "memory",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/mod.zig"),
            .target = b.resolveTargetQuery(.{
                .cpu_arch = .wasm32,
                .os_tag = .freestanding,
            }),
            .optimize = .fast,
            .strip = true,
        }),
    });
    wasm.entry = .disabled;
    wasm.rdynamic = true;
    wasm.stack_size = 64 * 1024;
    wasm.initial_memory = 4 * 64 * 1024;
    wasm.max_memory = 2 * 1024 * 1024 * 1024;

    const wasm_opt = b.addSystemCommand(&.{"wasm-opt"});
    wasm_opt.addFileArg2(wasm.getEmittedBin(), .{});
    wasm_opt.addArgs(&.{ "-O3", "-o" });
    const optimised_wasm = wasm_opt.addOutputFileArg2("mod.wasm", .{});

    const staging = b.addWriteFiles();
    _ = staging.addCopyFile(b.path("src/mod.ts"), "mod.ts");
    _ = staging.addCopyFile(optimised_wasm, "mod.wasm");
    staging.step.dependOn(&typecheck.step);

    b.installDirectory(.{
        .source_dir = staging.getDirectory(),
        .install_dir = .prefix,
        .install_subdir = "",
    });
}
