import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createMediaService} from './service.mjs';
import {createAudioJob,probeAudioTracks} from './compatible-audio.mjs';

// Keep all real files, network connections and FFmpeg processes out of the fixture.
vi.mock('node:fs/promises',async importOriginal=>({...await importOriginal(),rm:vi.fn(async()=>{})}));
vi.mock('webtorrent',()=>({default:vi.fn()}));
vi.mock('./compatible-audio.mjs',async importOriginal=>({
  ...await importOriginal(),
  createAudioJob:vi.fn(),
  probeAudioTracks:vi.fn(async()=>({audioTracks:[],subtitleTracks:[]})),
}));

const source={infoHash:'a'.repeat(40),videoId:'tt123:1:1'};
const add=vi.fn(()=>{
  const torrent=Object.assign(new EventEmitter(),{
    files:['Show.S01E01.mkv','Show.S01E02.mkv'].map(name=>({name,length:1024,deselect(){}})),
    destroy(_options,done){this.destroyed=true;done();},
  });
  queueMicrotask(()=>torrent.emit('ready'));
  return torrent;
});
const client=()=>Object.assign(new EventEmitter(),{add,destroy:done=>done()});
let service;
async function request(method,url,input={},res=new EventEmitter()){
  service??=createMediaService({clientFactory:client,inspectionClientFactory:client,pieceCache:1024*1024});
  const req=Object.assign(Readable.from([JSON.stringify(input)]),{
    method,url,socket:{localPort:5176},headers:{host:'localhost:5176','content-type':'application/json'},
  });
  Object.assign(res,{
    setHeader(){},
    writeHead(status){this.status=status;},
    end(data){this.body=JSON.parse(data);},
  });
  await service.handle(req,res);
  return res;
}
afterEach(async()=>{
  await service?.close();
  service=undefined;
  vi.clearAllMocks();
});

describe('engine playback sessions',()=>{
  it('caches file-specific inspections independently from automatic selection in the same pack',async()=>{
    const inspect=async fileIdx=>(await request('POST','/api/torrent-inspections',{...source,fileIdx})).body.fileIndex;
    expect(await inspect(1)).toBe(1);
    expect(await inspect(0)).toBe(0);
    expect(await inspect()).toBe(0);
    expect(await inspect(1)).toBe(1);
    expect(probeAudioTracks).toHaveBeenCalledTimes(3);
  });
  it('cleans up a new session when the caller disconnects before receiving the session ID',async()=>{
    const response=new EventEmitter();
    const start=add.getMockImplementation();
    add.mockImplementationOnce(()=>{
      response.destroyed=true;
      response.emit('close');
      return start();
    });
    await request('POST','/api/torrents',source,response);
    expect((await request('GET','/api/streaming/health')).body.active).toBe(0);
    expect(add.mock.results[0].value.destroyed).toBe(true);
  });
  it('stopping a session cancels pending audio preparation before waiting for its queue',async()=>{
    const session=(await request('POST','/api/torrents',source)).body;
    const route='/api/torrents/'+session.id;
    const started=Promise.withResolvers();
    const preparation=Promise.withResolvers();
    createAudioJob.mockImplementationOnce((...args)=>{
      const {signal}=args.at(-1);
      signal.addEventListener('abort',()=>preparation.reject(Error('Cancelled')));
      started.resolve(signal);
      return preparation.promise;
    });
    const audio=request('POST',route+'/audio',{start:25});
    const signal=await started.promise;
    const stop=request('DELETE',route);
    await new Promise(resolve=>setImmediate(resolve));
    const cancelled=signal.aborted;
    preparation.reject(Error('Test cleanup'));
    await Promise.all([audio,stop]);
    expect(cancelled).toBe(true);
  });
});
