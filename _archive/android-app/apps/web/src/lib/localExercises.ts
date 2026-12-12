/**
 * 本地动作：用户自己添加的动作 + 素材（图片 / GIF / 视频）全部存在这台设备上。
 *  - 元数据 → localStorage（`orea.localExercises`）
 *  - 素材 Blob → IndexedDB（库名 orea-local，store: media）
 * 不上传、不进数据库、换设备就没有——这是产品要求，也是隐私边界。
 */

export type LocalExercise = {
  id: string;
  name: string;
  nameZh: string;
  bodyPart: string;
  equipment: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  trainingType: 'strength' | 'cardio' | 'stretch';
  gender: 'male' | 'female' | 'other';
  instructions: string;
  mediaId: string | null;
  mediaKind: 'image' | 'gif' | 'video' | null;
  mediaName: string | null;
  createdAt: string;
};

const META_KEY = 'orea.localExercises';
const DB_NAME = 'orea-local';
const STORE = 'media';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export function listLocal(): LocalExercise[] {
  const raw = localStorage.getItem(META_KEY);
  if (!raw) return [];
  const list = JSON.parse(raw) as LocalExercise[];
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function writeMeta(list: LocalExercise[]): void {
  localStorage.setItem(META_KEY, JSON.stringify(list));
}

/** 保存一个本地动作；文件存在就一起存进 IndexedDB，返回它的 objectURL */
export async function saveLocal(
  input: Omit<LocalExercise, 'id' | 'createdAt' | 'mediaId' | 'mediaKind' | 'mediaName'>,
  file: File | null
): Promise<LocalExercise> {
  const id = `local_${Date.now()}`;
  let mediaId: string | null = null;
  let mediaKind: LocalExercise['mediaKind'] = null;

  if (file) {
    mediaId = `media_${id}`;
    mediaKind = file.type.startsWith('video') ? 'video' : file.type === 'image/gif' ? 'gif' : 'image';
    await withStore('readwrite', (store) => store.put(file, mediaId));
  }

  const item: LocalExercise = {
    ...input,
    id,
    mediaId,
    mediaKind,
    mediaName: file?.name ?? null,
    createdAt: new Date().toISOString()
  };
  writeMeta([item, ...listLocal()]);
  return item;
}

export function deleteLocal(id: string): void {
  const list = listLocal();
  const target = list.find((x) => x.id === id);
  if (target?.mediaId) void withStore('readwrite', (store) => store.delete(target.mediaId!));
  writeMeta(list.filter((x) => x.id !== id));
}

/** 取素材的展示地址（blob URL），用完要 revoke */
export async function mediaUrlOf(id: string | null): Promise<string | null> {
  if (!id) return null;
  const blob = await withStore<Blob | undefined>('readonly', (store) => store.get(id));
  return blob ? URL.createObjectURL(blob) : null;
}

export function revoke(url: string | null): void {
  if (url) URL.revokeObjectURL(url);
}

/* ---------- 给「服务端动作」挂本机素材（按示范对象分开存） ---------- */

const OVERRIDE_PREFIX = 'override';

export function overrideKey(exerciseId: number | string, gender: 'male' | 'female' | 'other'): string {
  return `${OVERRIDE_PREFIX}_${exerciseId}_${gender}`;
}

export async function saveOverride(
  exerciseId: number | string,
  gender: 'male' | 'female' | 'other',
  file: File
): Promise<void> {
  await withStore('readwrite', (store) => store.put(file, overrideKey(exerciseId, gender)));
}

export async function overrideUrl(
  exerciseId: number | string,
  gender: 'male' | 'female' | 'other'
): Promise<string | null> {
  const blob = await withStore<Blob | undefined>('readonly', (store) => store.get(overrideKey(exerciseId, gender)));
  return blob ? URL.createObjectURL(blob) : null;
}

export async function clearOverride(exerciseId: number | string, gender: 'male' | 'female' | 'other'): Promise<void> {
  await withStore('readwrite', (store) => store.delete(overrideKey(exerciseId, gender)));
}
