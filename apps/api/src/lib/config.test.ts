import { describe, expect, it, vi } from 'vitest';
import { readConfig } from './config';
import { allowedOrigin, trustedOrigins } from './origins';
import { sendSms } from './sms';
const production=()=>({NODE_ENV:'production',APP_URL:'https://api.lakay.app',AUTH_SECRET:'random-production-test-secret-0123456789',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),TWILIO_AUTH_TOKEN:'b'.repeat(32),TWILIO_FROM:'+15555550101',BEEPER_PROJECT_ID:'lakay-test-project',BEEPER_SERVER_KEY:'bpr_live_test_server_key_0123456789'});
describe('production configuration',()=>{
  it('requires HTTPS, strong secrets and real SMS configuration before serving',()=>{
    expect(readConfig(production()).NODE_ENV).toBe('production');
    for(const value of ['http://api.lakay.app','https://localhost','https://api.lakay.app/path','https://user:pass@api.lakay.app']) expect(()=>readConfig({...production(),APP_URL:value})).toThrow();
    for(const value of ['change-me','short','replace-this-with-a-long-example-secret']) expect(()=>readConfig({...production(),AUTH_SECRET:value})).toThrow('AUTH_SECRET');
    for(const key of ['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM','BEEPER_PROJECT_ID','BEEPER_SERVER_KEY']) expect(()=>readConfig({...production(),[key]:''})).toThrow(key);
    expect(()=>readConfig({...production(),WEB_APP_URL:'http://app.test'})).toThrow('WEB_APP_URL');
  });
  it('preserves development setup while keeping production browser origins explicit',()=>{
    const local=readConfig({APP_URL:'http://localhost:3101',AUTH_SECRET:'dev'});
    expect(allowedOrigin(local,'http://localhost:8082')).toBe(true);
    const prod=readConfig({...production(),WEB_APP_URL:'https://lakay.app'});
    expect(trustedOrigins(prod)).toContain('https://lakay.app');
    expect(allowedOrigin(prod,'https://untrusted.test')).toBe(false);
    expect(allowedOrigin(prod,'http://localhost:8082')).toBe(false);
    expect(allowedOrigin(prod,'exp://')).toBe(false);
    expect(allowedOrigin(prod,'lakay://')).toBe(true);
  });
  it('does not log production OTPs when SMS configuration is missing',async()=>{
    const log=vi.spyOn(console,'log').mockImplementation(()=>{});
    try { await expect(sendSms({NODE_ENV:'production',APP_URL:'https://api.lakay.app',AUTH_SECRET:'test'},'+50937000001','secret OTP')).rejects.toThrow('SMS provider');expect(log).not.toHaveBeenCalled(); }
    finally{log.mockRestore();}
  });
  it('does not expose provider response bodies containing private SMS details',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>new Response('private OTP and phone details',{status:401})));
    try { await expect(sendSms(readConfig(production()),'+50937000001','private OTP')).rejects.toThrow('SMS send failed (401)'); }
    finally {vi.unstubAllGlobals();}
  });
});
