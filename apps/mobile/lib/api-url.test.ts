import { describe, expect, it } from 'vitest';
import { apiUrlForRuntime } from './api-url';
describe('release API routing',()=>{
  it('uses the configured public API in a standalone app and supports LAN development',()=>{
    expect(apiUrlForRuntime('https://api.lakay.app/',undefined,false)).toBe('https://api.lakay.app');
    expect(apiUrlForRuntime(undefined,'192.168.1.20',true)).toBe('http://192.168.1.20:3101');
    expect(apiUrlForRuntime(undefined,undefined,true)).toBe('http://localhost:3101');
    expect(apiUrlForRuntime('http://localhost:3101',undefined,true)).toBe('http://localhost:3101');
  });
  it('rejects missing, insecure, credentialed or path-bearing release endpoints',()=>{
    expect(()=>apiUrlForRuntime(undefined,undefined,false)).toThrow('missing');
    for(const value of ['http://api.lakay.app','https://localhost','https://127.0.0.1','https://[::1]','https://name:password@api.lakay.app','https://api.lakay.app/trpc','https://api.lakay.app?x=1']) expect(()=>apiUrlForRuntime(value,undefined,false)).toThrow();
  });
});
