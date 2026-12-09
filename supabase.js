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
    } catch (_) {}
  }

  function 방코드정규화(값) {
    if (!값) return '';
    if (typeof 값 === 'string' || typeof 값 === 'number') {
      const s = String(값).trim();
      return /^\d{6}$/.test(s) ? s : '';
    }
    if (typeof 값 === 'object') {
      const 후보 = 값.방코드 ?? 값.room_code ?? 값.code ?? '';
      const s = String(후보 || '').trim();
      return /^\d{6}$/.test(s) ? s : '';
    }
    return '';
  }

  function 새방코드생성() {
    const 코드 = String(Math.floor(100000 + Math.random() * 900000));
    안전스토리지쓰기(방코드저장키, 코드);
    return 코드;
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

    if (정규화기본) {
      안전스토리지쓰기(방코드저장키, 정규화기본);
      return 정규화기본;
    }

    const 저장된코드 = 방코드정규화(안전스토리지읽기(방코드저장키) || '');
    if (저장된코드) return 저장된코드;

    return 새방코드생성();
  }

  function 방코드저장하기(방코드) {
    const 정리된 = 방코드정규화(방코드);
    if (!정리된) {
      return 새방코드생성();
    }
    안전스토리지쓰기(방코드저장키, 정리된);
    return 정리된;
  }

  let 클라이언트캐시 = null;

  async function supabase클라이언트가져오기() {
    if (클라이언트캐시) return 클라이언트캐시;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;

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

  async function 원격방상태보장하기(방코드또는상태, 초기설정 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return null;

    const { data: 기존방, error: 조회오류 } = await client
      .from('customs_rooms')
      .select('*')
      .eq('room_code', 코드)
      .maybeSingle();

    if (!조회오류 && 기존방) return 기존방;

    const src = typeof 방코드또는상태 === 'object' && 방코드또는상태 ? 방코드또는상태 : 초기설정;
    const 페이로드 = {
      room_code: 코드,
      stage: Number(src.현재단계 ?? src.stage ?? 1),
      unit_mode: src.활동단위 === '학생 개인별' ? 'personal' : (src.unit_mode || 'group'),
      group_count: Number(src.모둠수 ?? src.group_count ?? 6),
      pass_score: Number(src.통과기준선 ?? src.pass_score ?? 85),
      current_question: src.current_question ?? null,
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

  async function 원격방상태저장하기(방코드또는상태, 상태패치또는문항 = {}) {
    const client = await supabase클라이언트가져오기();
    const isStateObj = typeof 방코드또는상태 === 'object' && 방코드또는상태 !== null;
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return null;

    let 패치 = {};
    if (isStateObj) {
      const s = 방코드또는상태;
      const 삼단계열림여부 = Boolean(s.단계해금 && s.단계해금.삼단계);
      const 이단계열림여부 = Boolean(s.단계해금 && s.단계해금.이단계);
      const 저장단계 = 삼단계열림여부
        ? Math.max(3, Number(s.현재단계 ?? s.stage ?? 3))
        : (이단계열림여부 ? Math.max(2, Number(s.현재단계 ?? s.stage ?? 2)) : Number(s.현재단계 ?? s.stage ?? 1));

      패치 = {
        stage: 저장단계,
        unit_mode: s.활동단위 ? (s.활동단위 === '학생 개인별' ? 'personal' : 'group') : s.unit_mode,
        group_count: s.모둠수 ?? s.group_count,
        pass_score: s.통과기준선 ?? s.pass_score
      };

      const 메타정보 = {
        학생수: s.학생수 ?? 24,
        모둠별학생배정사용: !!s.모둠별학생배정사용,
        학생모둠배정: s.학생모둠배정 || {},
        삼단계설정: s.삼단계설정 || { 활동단위: s.활동단위 || '모둠별', 문항수: 2, 현재순서번호: 1, 현재순서진행문항: 0 }
      };

      if (상태패치또는문항 !== undefined && (상태패치또는문항 === null || typeof 상태패치또는문항 === 'object')) {
        if (상태패치또는문항 === null) {
          패치.current_question = { _roomMeta: 메타정보 };
        } else if ('출제도형' in 상태패치또는문항 || '동시제출목록' in 상태패치또는문항) {
          패치.current_question = { ...상태패치또는문항, _roomMeta: 메타정보 };
        } else if (상태패치또는문항.current_question !== undefined) {
          패치.current_question = 상태패치또는문항.current_question
            ? { ...상태패치또는문항.current_question, _roomMeta: 메타정보 }
            : { _roomMeta: 메타정보 };
        } else {
          Object.assign(패치, 상태패치또는문항);
          패치.current_question = { ...(s.삼단계현재문항 || {}), _roomMeta: 메타정보 };
        }
      } else {
        패치.current_question = { ...(s.삼단계현재문항 || {}), _roomMeta: 메타정보 };
      }
    } else {
      패치 = 상태패치또는문항 || {};
    }

    const 업데이트 = {
      room_code: 코드,
      updated_at: new Date().toISOString()
    };

    if (패치.stage !== undefined) 업데이트.stage = Number(패치.stage);
    if (패치.unit_mode !== undefined) 업데이트.unit_mode = 패치.unit_mode;
    if (패치.group_count !== undefined) 업데이트.group_count = Number(패치.group_count);
    if (패치.pass_score !== undefined) 업데이트.pass_score = Number(패치.pass_score);
    if (패치.current_question !== undefined) 업데이트.current_question = 패치.current_question;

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

  async function 원격방상태불러오기(방코드또는상태) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 원격참가자저장하기(arg1, arg2, arg3) {
    const client = await supabase클라이언트가져오기();
    if (!client) return null;

    let 코드 = '';
    let 참가자데이터 = null;

    if (typeof arg1 === 'string' && typeof arg2 === 'object' && arg2 !== null) {
      코드 = 방코드가져오기(arg1);
      참가자데이터 = arg2;
    } else if (
      (arg1 === '모둠별' || arg1 === '학생 개인별' || arg1 === 'group' || arg1 === 'personal') &&
      arg2 !== undefined &&
      typeof arg3 === 'object'
    ) {
      코드 = 방코드가져오기();
      const isGroup = arg1 === '모둠별' || arg1 === 'group';
      참가자데이터 = {
        unit_type: isGroup ? 'group' : 'personal',
        unit_key: String(arg2),
        display_name: isGroup ? `${arg2}모둠` : `${arg2}번 학생`,
        score: Number(arg3.코인 ?? arg3.score ?? 500),
        learn_counts: arg3.학습카운트 ?? arg3.learn_counts ?? {}
      };
    } else {
      코드 = 방코드가져오기(arg1);
      참가자데이터 = arg2;
    }

    if (!코드 || !참가자데이터) return null;
    await 원격방상태보장하기(코드);

    const rawType = 참가자데이터.unit_type || 참가자데이터.단위유형 || 'group';
    const unitType = (rawType === '학생 개인별' || rawType === 'personal') ? 'personal' : 'group';
    const unitKey = String(참가자데이터.unit_key || 참가자데이터.단위키 || 참가자데이터.번호 || 참가자데이터.display_name || '1');
    const displayName = String(
      참가자데이터.display_name ||
      참가자데이터.이름 ||
      (unitType === 'group' ? `${unitKey}모둠` : `${unitKey}번 학생`)
    );

    const 페이로드 = {
      room_code: 코드,
      unit_type: unitType,
      unit_key: unitKey,
      display_name: displayName,
      assigned_group: 참가자데이터.assigned_group ?? 참가자데이터.배정모둠 ?? null,
      score: Number(참가자데이터.score ?? 참가자데이터.코인 ?? 500),
      learn_counts: 참가자데이터.learn_counts ?? 참가자데이터.학습카운트 ?? {},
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

  async function 원격참가자목록불러오기(방코드또는상태) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 원격갤러리항목저장하기(arg1, arg2) {
    const client = await supabase클라이언트가져오기();
    let 코드 = '';
    let 항목 = null;

    if (typeof arg1 === 'object' && arg1 !== null && !arg2) {
      코드 = 방코드가져오기(arg1.방코드 || arg1.room_code);
      항목 = arg1;
    } else {
      코드 = 방코드가져오기(arg1);
      항목 = arg2;
    }

    const imgData = 항목 && (항목.image_data || 항목.이미지DataURL || 항목.imageData);
    if (!client || !코드 || !imgData) return null;

    await 원격방상태보장하기(코드);

    const 라벨 = String(
      항목.participant_label ||
      항목.author_name ||
      항목.주체라벨 ||
      항목.label ||
      '참가자'
    );
    const 키 = String(
      항목.participant_key ||
      항목.주체키 ||
      라벨
    );

    const 페이로드 = {
      room_code: 코드,
      participant_key: 키,
      participant_label: 라벨,
      shape_name: 항목.shape_name || 항목.shape_type || 항목.도형 || '원기둥',
      data_type: 항목.data_type || 항목.source_type || 항목.유형 || '물건',
      image_data: imgData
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

  async function 원격갤러리불러오기(방코드또는상태, 제한수 = 60) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 실시간방구독하기(방코드또는상태, 콜백맵 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return () => {};

    const 채널 = client
      .channel(`customs_room_${코드}_${Math.random().toString(36).slice(2, 6)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_rooms', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onRoomUpdate === 'function') {
            콜백맵.onRoomUpdate(payload.new || payload.old, payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_participants', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onParticipantUpdate === 'function') {
            콜백맵.onParticipantUpdate(payload.new || payload.old, payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'customs_gallery', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onGalleryInsert === 'function') {
            콜백맵.onGalleryInsert(payload.new, payload);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(채널);
      } catch (e) {}
    };
  }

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
})(window);// supabase.js - 세관 검수소 Supabase 연동 및 실시간 동기화 모듈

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
    } catch (_) {}
  }

  function 방코드정규화(값) {
    if (!값) return '';
    if (typeof 값 === 'string' || typeof 값 === 'number') {
      const s = String(값).trim();
      return /^\d{6}$/.test(s) ? s : '';
    }
    if (typeof 값 === 'object') {
      const 후보 = 값.방코드 ?? 값.room_code ?? 값.code ?? '';
      const s = String(후보 || '').trim();
      return /^\d{6}$/.test(s) ? s : '';
    }
    return '';
  }

  function 새방코드생성() {
    const 코드 = String(Math.floor(100000 + Math.random() * 900000));
    안전스토리지쓰기(방코드저장키, 코드);
    return 코드;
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

    if (정규화기본) {
      안전스토리지쓰기(방코드저장키, 정규화기본);
      return 정규화기본;
    }

    const 저장된코드 = 방코드정규화(안전스토리지읽기(방코드저장키) || '');
    if (저장된코드) return 저장된코드;

    return 새방코드생성();
  }

  function 방코드저장하기(방코드) {
    const 정리된 = 방코드정규화(방코드);
    if (!정리된) {
      return 새방코드생성();
    }
    안전스토리지쓰기(방코드저장키, 정리된);
    return 정리된;
  }

  let 클라이언트캐시 = null;

  async function supabase클라이언트가져오기() {
    if (클라이언트캐시) return 클라이언트캐시;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;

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

  async function 원격방상태보장하기(방코드또는상태, 초기설정 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return null;

    const { data: 기존방, error: 조회오류 } = await client
      .from('customs_rooms')
      .select('*')
      .eq('room_code', 코드)
      .maybeSingle();

    if (!조회오류 && 기존방) return 기존방;

    const src = typeof 방코드또는상태 === 'object' && 방코드또는상태 ? 방코드또는상태 : 초기설정;
    const 페이로드 = {
      room_code: 코드,
      stage: Number(src.현재단계 ?? src.stage ?? 1),
      unit_mode: src.활동단위 === '학생 개인별' ? 'personal' : (src.unit_mode || 'group'),
      group_count: Number(src.모둠수 ?? src.group_count ?? 6),
      pass_score: Number(src.통과기준선 ?? src.pass_score ?? 85),
      current_question: src.current_question ?? null,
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

  async function 원격방상태저장하기(방코드또는상태, 상태패치또는문항 = {}) {
    const client = await supabase클라이언트가져오기();
    const isStateObj = typeof 방코드또는상태 === 'object' && 방코드또는상태 !== null;
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return null;

    let 패치 = {};
    if (isStateObj) {
      const s = 방코드또는상태;
      const 삼단계열림여부 = Boolean(s.단계해금 && s.단계해금.삼단계);
      const 이단계열림여부 = Boolean(s.단계해금 && s.단계해금.이단계);
      const 저장단계 = 삼단계열림여부
        ? Math.max(3, Number(s.현재단계 ?? s.stage ?? 3))
        : (이단계열림여부 ? Math.max(2, Number(s.현재단계 ?? s.stage ?? 2)) : Number(s.현재단계 ?? s.stage ?? 1));

      패치 = {
        stage: 저장단계,
        unit_mode: s.활동단위 ? (s.활동단위 === '학생 개인별' ? 'personal' : 'group') : s.unit_mode,
        group_count: s.모둠수 ?? s.group_count,
        pass_score: s.통과기준선 ?? s.pass_score
      };

      const 메타정보 = {
        학생수: s.학생수 ?? 24,
        모둠별학생배정사용: !!s.모둠별학생배정사용,
        학생모둠배정: s.학생모둠배정 || {},
        삼단계설정: s.삼단계설정 || { 활동단위: s.활동단위 || '모둠별', 문항수: 2, 현재순서번호: 1, 현재순서진행문항: 0 }
      };

      if (상태패치또는문항 !== undefined && (상태패치또는문항 === null || typeof 상태패치또는문항 === 'object')) {
        if (상태패치또는문항 === null) {
          패치.current_question = { _roomMeta: 메타정보 };
        } else if ('출제도형' in 상태패치또는문항 || '동시제출목록' in 상태패치또는문항) {
          패치.current_question = { ...상태패치또는문항, _roomMeta: 메타정보 };
        } else if (상태패치또는문항.current_question !== undefined) {
          패치.current_question = 상태패치또는문항.current_question
            ? { ...상태패치또는문항.current_question, _roomMeta: 메타정보 }
            : { _roomMeta: 메타정보 };
        } else {
          Object.assign(패치, 상태패치또는문항);
          패치.current_question = { ...(s.삼단계현재문항 || {}), _roomMeta: 메타정보 };
        }
      } else {
        패치.current_question = { ...(s.삼단계현재문항 || {}), _roomMeta: 메타정보 };
      }
    } else {
      패치 = 상태패치또는문항 || {};
    }

    const 업데이트 = {
      room_code: 코드,
      updated_at: new Date().toISOString()
    };

    if (패치.stage !== undefined) 업데이트.stage = Number(패치.stage);
    if (패치.unit_mode !== undefined) 업데이트.unit_mode = 패치.unit_mode;
    if (패치.group_count !== undefined) 업데이트.group_count = Number(패치.group_count);
    if (패치.pass_score !== undefined) 업데이트.pass_score = Number(패치.pass_score);
    if (패치.current_question !== undefined) 업데이트.current_question = 패치.current_question;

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

  async function 원격방상태불러오기(방코드또는상태) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 원격참가자저장하기(arg1, arg2, arg3) {
    const client = await supabase클라이언트가져오기();
    if (!client) return null;

    let 코드 = '';
    let 참가자데이터 = null;

    if (typeof arg1 === 'string' && typeof arg2 === 'object' && arg2 !== null) {
      코드 = 방코드가져오기(arg1);
      참가자데이터 = arg2;
    } else if (
      (arg1 === '모둠별' || arg1 === '학생 개인별' || arg1 === 'group' || arg1 === 'personal') &&
      arg2 !== undefined &&
      typeof arg3 === 'object'
    ) {
      코드 = 방코드가져오기();
      const isGroup = arg1 === '모둠별' || arg1 === 'group';
      참가자데이터 = {
        unit_type: isGroup ? 'group' : 'personal',
        unit_key: String(arg2),
        display_name: isGroup ? `${arg2}모둠` : `${arg2}번 학생`,
        score: Number(arg3.코인 ?? arg3.score ?? 500),
        learn_counts: arg3.학습카운트 ?? arg3.learn_counts ?? {}
      };
    } else {
      코드 = 방코드가져오기(arg1);
      참가자데이터 = arg2;
    }

    if (!코드 || !참가자데이터) return null;
    await 원격방상태보장하기(코드);

    const rawType = 참가자데이터.unit_type || 참가자데이터.단위유형 || 'group';
    const unitType = (rawType === '학생 개인별' || rawType === 'personal') ? 'personal' : 'group';
    const unitKey = String(참가자데이터.unit_key || 참가자데이터.단위키 || 참가자데이터.번호 || 참가자데이터.display_name || '1');
    const displayName = String(
      참가자데이터.display_name ||
      참가자데이터.이름 ||
      (unitType === 'group' ? `${unitKey}모둠` : `${unitKey}번 학생`)
    );

    const 페이로드 = {
      room_code: 코드,
      unit_type: unitType,
      unit_key: unitKey,
      display_name: displayName,
      assigned_group: 참가자데이터.assigned_group ?? 참가자데이터.배정모둠 ?? null,
      score: Number(참가자데이터.score ?? 참가자데이터.코인 ?? 500),
      learn_counts: 참가자데이터.learn_counts ?? 참가자데이터.학습카운트 ?? {},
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

  async function 원격참가자목록불러오기(방코드또는상태) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 원격갤러리항목저장하기(arg1, arg2) {
    const client = await supabase클라이언트가져오기();
    let 코드 = '';
    let 항목 = null;

    if (typeof arg1 === 'object' && arg1 !== null && !arg2) {
      코드 = 방코드가져오기(arg1.방코드 || arg1.room_code);
      항목 = arg1;
    } else {
      코드 = 방코드가져오기(arg1);
      항목 = arg2;
    }

    const imgData = 항목 && (항목.image_data || 항목.이미지DataURL);
    if (!client || !코드 || !imgData) return null;

    await 원격방상태보장하기(코드);

    const 페이로드 = {
      room_code: 코드,
      shape_type: 항목.shape_type || 항목.도형 || '원기둥',
      source_type: 항목.source_type || 항목.유형 || 항목.출처 || '물건',
      label: 항목.label || 항목.라벨 || `${항목.도형 || '도형'} 샘플`,
      author_name: 항목.author_name || 항목.주체라벨 || 항목.작성자 || null,
      group_name: 항목.group_name || 항목.모둠 || null,
      image_data: imgData,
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

  async function 원격갤러리불러오기(방코드또는상태, 제한수 = 60) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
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

  async function 실시간방구독하기(방코드또는상태, 콜백맵 = {}) {
    const client = await supabase클라이언트가져오기();
    const 코드 = 방코드가져오기(방코드또는상태);
    if (!client || !코드) return () => {};

    const 채널 = client
      .channel(`customs_room_${코드}_${Math.random().toString(36).slice(2, 6)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_rooms', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onRoomUpdate === 'function') {
            콜백맵.onRoomUpdate(payload.new || payload.old, payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customs_participants', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onParticipantUpdate === 'function') {
            콜백맵.onParticipantUpdate(payload.new || payload.old, payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'customs_gallery', filter: `room_code=eq.${코드}` },
        (payload) => {
          if (typeof 콜백맵.onGalleryInsert === 'function') {
            콜백맵.onGalleryInsert(payload.new, payload);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(채널);
      } catch (e) {}
    };
  }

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