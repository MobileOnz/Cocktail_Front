/**
 * 바 탭 서버 스위치 (lib/flags.ts).
 * Release 빌드 기준(__DEV__=false)으로 모듈을 새로 불러 검증한다.
 */
// isolateModules 로 모듈을 다시 불러도 같은 저장소를 보도록 바깥 변수에 둔다.
const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => void mockStore.set(k, v),
  clear: async () => mockStore.clear(),
}));
const AsyncStorage = {
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => void mockStore.set(k, v),
  clear: async () => mockStore.clear(),
};

type Flags = typeof import('../src/lib/flags');

function loadRelease(): Flags {
  (global as any).__DEV__ = false;
  let mod!: Flags;
  jest.isolateModules(() => {
    mod = require('../src/lib/flags');
  });
  return mod;
}

const current = (mod: Flags) => mod.getBarTabEnabled();

describe('바 탭 스위치', () => {
  const realDev = (global as any).__DEV__;
  afterEach(async () => {
    (global as any).__DEV__ = realDev;
    await AsyncStorage.clear();
  });

  it('Release 첫 실행은 꺼져 있다', () => {
    expect(current(loadRelease())).toBe(false);
  });

  it('서버가 켜면 켜지고 캐시한다', async () => {
    const mod = loadRelease();
    mod.applyServerFlags({barTabEnabled: true});
    expect(current(mod)).toBe(true);
    expect(await AsyncStorage.getItem('flags.barTabEnabled')).toBe('true');
  });

  it('옛 서버(필드 없음)는 값을 바꾸지 않는다', () => {
    const mod = loadRelease();
    mod.applyServerFlags({barTabEnabled: true});
    mod.applyServerFlags({});
    expect(current(mod)).toBe(true);
  });

  it('다음 실행은 캐시값으로 시작한다', async () => {
    await AsyncStorage.setItem('flags.barTabEnabled', 'true');
    const mod = loadRelease();
    mod.hydrateFlags();
    await new Promise<void>(r => setImmediate(() => r()));
    expect(current(mod)).toBe(true);
  });

  it('Debug 빌드는 항상 켜져 있다', () => {
    (global as any).__DEV__ = true;
    let mod!: Flags;
    jest.isolateModules(() => {
      mod = require('../src/lib/flags');
    });
    mod.applyServerFlags({barTabEnabled: false});
    expect(current(mod)).toBe(true);
  });
});
