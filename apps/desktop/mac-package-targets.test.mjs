import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertPackagedPythonBackendTargetArch,
  assertSingleConcreteArch,
  expectedFileArchitectureForTarget,
  getFlagValue,
  getMacAppPath,
  resolveConcreteTargetArchs,
} from './scripts/mac-package-targets.mjs';

describe('mac package target helpers', () => {
  it('reads inline and separated flag values', () => {
    expect(getFlagValue(['--arch=x64'], ['--arch', '-a'])).toBe('x64');
    expect(getFlagValue(['-a=arm64'], ['--arch', '-a'])).toBe('arm64');
    expect(getFlagValue(['-a', 'arm64'], ['--arch', '-a'])).toBe('arm64');
    expect(getFlagValue(['--platform', 'darwin'], ['--platform', '-p'])).toBe('darwin');
  });

  it.each([
    { args: ['--arch=x64', '-a', 'arm64'], names: ['--arch', '-a'] },
    { args: ['-a', 'arm64', '--arch=arm64'], names: ['--arch', '-a'] },
    { args: ['-p=darwin', '--platform', 'darwin'], names: ['--platform', '-p'] },
    { args: ['--platform', 'darwin', '-p=darwin'], names: ['--platform', '-p'] },
  ])('rejects duplicate target flags across aliases and value forms: $args', ({ args, names }) => {
    expect(() => getFlagValue(args, names)).toThrow(/may only be specified once/);
  });

  it('resolves Forge multi-arch input to concrete macOS app outputs', () => {
    expect(resolveConcreteTargetArchs('all', 'darwin', '42.4.1')).toEqual(['x64', 'arm64', 'universal']);
    expect(resolveConcreteTargetArchs('x64,arm64', 'darwin')).toEqual(['x64', 'arm64']);
    expect(resolveConcreteTargetArchs('x64, arm64', 'darwin')).toEqual(['x64', 'arm64']);
    expect(resolveConcreteTargetArchs('universal', 'darwin')).toEqual(['universal']);
  });

  it('uses Packager architecture data for all targets', () => {
    expect(resolveConcreteTargetArchs('all', 'linux', '42.4.1')).toContain('x64');
  });

  it('rejects direct verifier calls for non-concrete arch values', () => {
    expect(() => assertSingleConcreteArch('all')).toThrow('requires one concrete architecture');
    expect(() => assertSingleConcreteArch('x64,arm64')).toThrow('requires one concrete architecture');
    expect(() => assertSingleConcreteArch('arm64')).not.toThrow();
  });

  it('rejects macOS package targets that cannot match the packaged Python backend', () => {
    expect(() => assertPackagedPythonBackendTargetArch('arm64', 'darwin', 'arm64', 'darwin')).not.toThrow();
    expect(() => assertPackagedPythonBackendTargetArch('x64', 'linux', 'arm64', 'darwin')).not.toThrow();
    expect(() => assertPackagedPythonBackendTargetArch('x64', 'darwin', 'arm64', 'darwin')).toThrow('does not match host Python backend architecture');
    expect(() => assertPackagedPythonBackendTargetArch('universal', 'darwin', 'arm64', 'darwin')).toThrow('requires one concrete architecture');
    expect(() => assertPackagedPythonBackendTargetArch('all', 'darwin', 'arm64', 'darwin')).toThrow('requires one concrete architecture');
  });

  it('rejects Windows package targets built off a matching Windows host', () => {
    expect(() => assertPackagedPythonBackendTargetArch('x64', 'win32', 'x64', 'win32')).not.toThrow();
    expect(() => assertPackagedPythonBackendTargetArch('x64', 'win32', 'arm64', 'darwin')).toThrow('PyInstaller cannot cross-compile');
    expect(() => assertPackagedPythonBackendTargetArch('arm64', 'win32', 'x64', 'win32')).toThrow('does not match host Python backend architecture');
    expect(() => assertPackagedPythonBackendTargetArch('arm64', 'darwin', 'arm64', 'win32')).toThrow('PyInstaller cannot cross-compile');
  });

  it('builds package output paths and file architecture expectations', () => {
    expect(getMacAppPath('/repo', 'darwin', 'arm64')).toBe(resolve('/repo', 'out', 'The Institute-darwin-arm64', 'The Institute.app'));
    expect(expectedFileArchitectureForTarget('x64')).toBe('x86_64');
    expect(expectedFileArchitectureForTarget('arm64')).toBe('arm64');
  });
});
