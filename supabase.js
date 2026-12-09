// supabase.js - 세관 검수소 Supabase 연동 및 실시간 동기화 모듈

(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://yeefsglewhvzheytvlmt.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_xq0OuumIoNQgRauu5FF34w_IQ-lN75t';

  const 방코드저장키 = 'customs_room_code_v1';

  const 메모리저장소 = new Map();

function 안전스토리지읽기(키) {
  try {
    return window.localStorage.getItem(키);
  } catch (_) {
    return 메모리저장소.has(키) ? 메모리저장소.get(키) : null;
  }
}

function 안전스토리지쓰기(키, 값) {
  메모리저장소.set(키, String(값));
  try {
    window.localStorage.setItem(키, String(값));
  } catch (_) {
    // Edge 추적 방지 등으로 localStorage 차단 시 메모리 폴백 사용
  }
}

function 방코드정규화(값) {
  if (!값) return '';
  if (typeof 값 === 'string' || typeof 값 === 'number') {
    const s = String(값).trim();
    return s && s !== '[object Object]' ? s : '';
  }
  if (typeof 값 === 'object') {
    const 후보 = 값.방코드 ?? 값.room_code ?? 값.code ?? '';
    return 후보 && String(후보) !== '[object Object]' ? String(후보).trim() : '';
  }
  return '';
}

function 방코드가져오기(기본코드 = '') {
  const 정규화기본 = 방코드정규화(기본코드);
  try {
    const params = new URLSearchParams(window.location.search);
    const url방코드 = 방코드정규화(params.get('방') || params.get('room') || params.get('code') || '');
    if (url방코드) {
      안전스토리지쓰기(방코드저장키, url방코드);
      return url방코드;
    }
  } catch (_) {}

  const 저장된코드 = 방코드정규화(안전스토리지읽기(방코드저장키) || '');
  if (저장된코드) return 저장된코드;

  if (정규화기본) {
    안전스토리지쓰기(방코드저장키, 정규화기본);
    return 정규화기본;
  }

  const 새코드 = String(Math.floor(100000 + Math.random() * 900000));
  안전스토리지쓰기(방코드저장키, 새코드);
  return 새코드;
}

  function 방코드저장하기(방코드) {
    const 정리된코드 = String(방코드 || '').trim();
    if (!정리된코드) return '';
    try {
      localStorage.setItem(방코드저장키, 정리된코드);
    } catch (e) {}
    return 정리된코드;
  }

  function 새방코드생성() {
    const 코드 = String(Math.floor(100000 + Math.random() * 900000));
    return 방코드저장하기(코드);
  }

  let 클라이언트캐시 = null;

  async function supabase클라이언트가져오기() {
    if (클라이언트캐시) return 클라이언트캐시;
    if (!SUPABASE_URL || SUPABASE_URL.includes('여기에_') || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes('여기에_')) {
      return null;
    }

    if (window.supabase && typeof window.supabase.createClient === 'function') {
      클라이언트캐시 = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        realtime: { params: { eventsPerSecond: 10 } }
      });
      return 클라이언트캐시;
    }

    try {
      const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      클라이언트캐시 = mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        realtime: { params: { eventsPerSecond: 10 } }
      });
      return 클라이언트캐시;
    } catch (err) {
      console.warn('Supabase SDK 로드 실패:', err);
      return null;
    }
  }

  function 수파베이스초기화() {
    return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
  }

  async function 원격방상태보장하기(방코드, 초기설정 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return null;

    const { data: 기존방, error: 조회오류 } = await client
      .from('customs_rooms')
      .select('*')
      .eq('room_code', 코드)
      .maybeSingle();

    if (!조회오류 && 기존방) return 기존방;

    const 페이로드 = {
      room_code: 코드,
      stage: Number(초기설정.stage ?? 1),
      unit_mode: 초기설정.unit_mode || 'group',
      group_count: Number(초기설정.group_count ?? 6),
      pass_score: Number(초기설정.pass_score ?? 85),
      current_question: 초기설정.current_question ?? null,
      updated_at: new Date().toISOString()
    };

    const { data: 생성방, error: 삽입오류 } = await client
      .from('customs_rooms')
      .upsert(페이로드, { onConflict: 'room_code' })
      .select()
      .maybeSingle();

    if (삽입오류) {
      console.warn('방 생성 오류:', 삽입오류.message);
      return null;
    }
    return 생성방;
  }

  async function 원격방상태저장하기(방코드, 상태패치 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return null;

    const 업데이트 = {
      room_code: 코드,
      updated_at: new Date().toISOString()
    };

    if (상태패치.stage !== undefined) 업데이트.stage = Number(상태패치.stage);
    if (상태패치.unit_mode !== undefined) 업데이트.unit_mode = 상태패치.unit_mode;
    if (상태패치.group_count !== undefined) 업데이트.group_count = Number(상태패치.group_count);
    if (상태패치.pass_score !== undefined) 업데이트.pass_score = Number(상태패치.pass_score);
    if (상태패치.current_question !== undefined) 업데이트.current_question = 상태패치.current_question;

    const { data, error } = await client
      .from('customs_rooms')
      .upsert(업데이트, { onConflict: 'room_code' })
      .select()
      .maybeSingle();

    if (error) {
      console.warn('방 상태 저장 오류:', error.message);
      return null;
    }
    return data;
  }

  async function 원격방상태불러오기(방코드) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return null;

    const { data, error } = await client
      .from('customs_rooms')
      .select('*')
      .eq('room_code', 코드)
      .maybeSingle();

    if (error) {
      console.warn('방 상태 조회 오류:', error.message);
      return null;
    }
    return data;
  }

  async function 원격참가자저장하기(방코드, 참가자데이터) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드 || !참가자데이터) return null;

    await 원격방상태보장하기(코드);

    const unitType = 참가자데이터.unit_type || 참가자데이터.단위유형 || 'group';
    const unitKey = String(참가자데이터.unit_key || 참가자데이터.단위키 || 참가자데이터.display_name || 참가자데이터.이름 || '1모둠');
    const displayName = String(참가자데이터.display_name || 참가자데이터.이름 || unitKey);

    const 페이로드 = {
      room_code: 코드,
      unit_type: unitType,
      unit_key: unitKey,
      display_name: displayName,
      assigned_group: 참가자데이터.assigned_group ?? 참가자데이터.배정모둠 ?? null,
      score: Number(참가자데이터.score ?? 참가자데이터.점수 ?? 0),
      learn_counts: 참가자데이터.learn_counts ?? 참가자데이터.학습횟수 ?? {
        cylinder: { object: 0, image: 0, shape3d: 0 },
        cone: { object: 0, image: 0, shape3d: 0 },
        sphere: { object: 0, image: 0, shape3d: 0 }
      },
      updated_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from('customs_participants')
      .upsert(페이로드, { onConflict: 'room_code,unit_type,unit_key' })
      .select()
      .maybeSingle();

    if (error) {
      console.warn('참가자 저장 오류:', error.message);
      return null;
    }
    return data;
  }

  async function 원격참가자목록불러오기(방코드) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return [];

    const { data, error } = await client
      .from('customs_participants')
      .select('*')
      .eq('room_code', 코드)
      .order('updated_at', { ascending: true });

    if (error) {
      console.warn('참가자 목록 조회 오류:', error.message);
      return [];
    }
    return data || [];
  }

  async function 원격갤러리항목저장하기(방코드, 항목) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드 || !항목 || !항목.image_data) return null;

    await 원격방상태보장하기(코드);

    const 페이로드 = {
      room_code: 코드,
      shape_type: 항목.shape_type || 항목.도형 || 'cylinder',
      source_type: 항목.source_type || 항목.출처 || 'object',
      label: 항목.label || 항목.라벨 || '학습 샘플',
      author_name: 항목.author_name || 항목.작성자 || null,
      group_name: 항목.group_name || 항목.모둠 || null,
      image_data: 항목.image_data,
      created_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from('customs_gallery')
      .insert(페이로드)
      .select()
      .maybeSingle();

    if (error) {
      console.warn('갤러리 저장 오류:', error.message);
      return null;
    }
    return data;
  }

  async function 원격갤러리불러오기(방코드, 제한수 = 60) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return [];

    const { data, error } = await client
      .from('customs_gallery')
      .select('*')
      .eq('room_code', 코드)
      .order('created_at', { ascending: false })
      .limit(제한수);

    if (error) {
      console.warn('갤러리 조회 오류:', error.message);
      return [];
    }
    return data || [];
  }

  async function 실시간방구독하기(방코드, 콜백맵 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드);
    if (!client || !코드) return () => {};

    const 채널 = client
      .channel(`customs_room_${코드}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_rooms', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onRoomUpdate === 'function') 콜백맵.onRoomUpdate(payload.new || payload.old, payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_participants', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onParticipantUpdate === 'function') 콜백맵.onParticipantUpdate(payload);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'customs_gallery', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onGalleryInsert === 'function') 콜백맵.onGalleryInsert(payload.new, payload);
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(채널);
      } catch (e) {}
    };
  }

  // 전역 함수 및 모듈 객체 등록
  global.방코드가져오기 = 방코드가져오기;
  global.방코드저장하기 = 방코드저장하기;
  global.새방코드생성 = 새방코드생성;
  global.수파베이스초기화 = 수파베이스초기화;
  global.원격방상태보장하기 = 원격방상태보장하기;
  global.원격방상태저장하기 = 원격방상태저장하기;
  global.원격방상태불러오기 = 원격방상태불러오기;
  global.원격참가자저장하기 = 원격참가자저장하기;
  global.원격참가자목록불러오기 = 원격참가자목록불러오기;
  global.원격갤러리항목저장하기 = 원격갤러리항목저장하기;
  global.원격갤러리불러오기 = 원격갤러리불러오기;
  global.실시간방구독하기 = 실시간방구독하기;

  // 기존 한글/영문 혼용 호출명 호환 별칭
  global.원격참여자저장하기 = 원격참가자저장하기;
  global.원격참여자목록불러오기 = 원격참가자목록불러오기;
  global.원격실시간구독시작 = 실시간방구독하기;

  global.CustomsSupabase = {
    방코드가져오기,
    방코드저장하기,
    새방코드생성,
    수파베이스초기화,
    원격방상태보장하기,
    원격방상태저장하기,
    원격방상태불러오기,
    원격참가자저장하기,
    원격참가자목록불러오기,
    원격갤러리항목저장하기,
    원격갤러리불러오기,
    실시간방구독하기
  };
})(window);