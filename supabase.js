// supabase.js - 세관 검수소 Supabase 연동 및 실시간 동기화 모듈

(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://yeefsglewhvzheytvlmt.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_xq0OuumIoNQgRauu5FF34w_IQ-lN75t';

  const 방코드저장키 = 'customs_room_code_v1';
  const 앱방코드저장키 = 'shape_customs_ai_v3_room_code';
  const 메모리저장소 = new Map();

  function 안전스토리지읽기(키) {
    try {
      return window.localStorage.getItem(키);
    } catch (_) {
      return 메모리저장소.has(키) ? 메모리저장소.get(키) : null;
    }
  }

  function 안전스토리지쓰기(키, 값) {
    const 문자열값 = String(값);
    메모리저장소.set(키, 문자열값);
    try {
      window.localStorage.setItem(키, 문자열값);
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

  function 방코드양쪽저장(코드) {
    const 정리된 = 방코드정규화(코드);
    if (!정리된) return '';
    안전스토리지쓰기(방코드저장키, 정리된);
    안전스토리지쓰기(앱방코드저장키, 정리된);
    return 정리된;
  }

  function 새방코드생성() {
    const 코드 = String(Math.floor(100000 + Math.random() * 900000));
    방코드양쪽저장(코드);
    return 코드;
  }

  function 방코드가져오기(기본코드 = '') {
    const 정규화기본 = 방코드정규화(기본코드);
    try {
      const params = new URLSearchParams(window.location.search);
      const url방코드 = 방코드정규화(params.get('방') || params.get('room') || params.get('code') || '');
      if (url방코드) {
        방코드양쪽저장(url방코드);
        return url방코드;
      }
    } catch (_) {}

    if (정규화기본) {
      방코드양쪽저장(정규화기본);
      return 정규화기본;
    }

    const 저장된코드 = 방코드정규화(
      안전스토리지읽기(방코드저장키) || 안전스토리지읽기(앱방코드저장키) || ''
    );
    if (저장된코드) {
      방코드양쪽저장(저장된코드);
      return 저장된코드;
    }

    return 새방코드생성();
  }

  function 방코드저장하기(방코드) {
    const 정리된 = 방코드정규화(방코드);
    if (!정리된) {
      return 새방코드생성();
    }
    방코드양쪽저장(정리된);
    return 정리된;
  }

  function 단위코드정규화(값) {
    if (값 === '학생 개인별' || 값 === '개인' || 값 === 'personal' || 값 === 'student') {
      return 'personal';
    }
    return 'group';
  }

  function 참가자번호정규화(값) {
    const n = parseInt(값, 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  }

  function 빈학습카운트기본() {
    return {
      원기둥: { 물건: 0, 그림: 0, '3D': 0 },
      원뿔: { 물건: 0, 그림: 0, '3D': 0 },
      구: { 물건: 0, 그림: 0, '3D': 0 }
    };
  }

  function 빈점수반영기본() {
    return { 원기둥: 0, 원뿔: 0, 구: 0 };
  }

  function 학습카운트정규화(원본) {
    const 기본 = 빈학습카운트기본();
    if (!원본 || typeof 원본 !== 'object') return 기본;
    ['원기둥', '원뿔', '구'].forEach((도형) => {
      const src = 원본[도형];
      if (src && typeof src === 'object') {
        ['물건', '그림', '3D'].forEach((유형) => {
          const v = Number(src[유형]);
          기본[도형][유형] = Number.isFinite(v) && v >= 0 ? v : 0;
        });
      }
    });
    return 기본;
  }

  function 점수반영정규화(원본) {
    const 기본 = 빈점수반영기본();
    if (!원본 || typeof 원본 !== 'object') return 기본;
    ['원기둥', '원뿔', '구'].forEach((도형) => {
      const v = Number(원본[도형]);
      기본[도형] = Number.isFinite(v) ? v : 0;
    });
    return 기본;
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
    let unitType = 'group';
    let participantNo = 1;
    let 상세 = {};

    if (typeof arg1 === 'string' && typeof arg2 === 'object' && arg2 !== null) {
      코드 = 방코드가져오기(arg1);
      const rawType = arg2.unit_type || arg2.단위유형 || arg2.단위 || 'group';
      unitType = 단위코드정규화(rawType);
      participantNo = 참가자번호정규화(
        arg2.participant_no ?? arg2.unit_key ?? arg2.단위키 ?? arg2.번호 ?? 1
      );
      상세 = arg2;
    } else if (
      (arg1 === '모둠별' || arg1 === '학생 개인별' || arg1 === 'group' || arg1 === 'personal') &&
      arg2 !== undefined &&
      typeof arg3 === 'object' &&
      arg3 !== null
    ) {
      코드 = 방코드가져오기();
      unitType = 단위코드정규화(arg1);
      participantNo = 참가자번호정규화(arg2);
      상세 = arg3;
    } else if (typeof arg1 === 'object' && arg1 !== null) {
      코드 = 방코드가져오기(arg1.roomCode || arg1.방코드 || arg1.room_code || '');
      const rawType = arg1.unitType || arg1.unit_type || arg1.단위유형 || 'group';
      unitType = 단위코드정규화(rawType);
      participantNo = 참가자번호정규화(
        arg1.unitKey ?? arg1.participant_no ?? arg1.번호 ?? 1
      );
      상세 = arg1.data && typeof arg1.data === 'object' ? arg1.data : arg1;
    } else {
      코드 = 방코드가져오기(arg1);
      if (arg2 && typeof arg2 === 'object') {
        unitType = 단위코드정규화(arg2.unit_type || arg2.단위유형 || 'group');
        participantNo = 참가자번호정규화(arg2.participant_no ?? arg2.unit_key ?? arg2.번호 ?? 1);
        상세 = arg2;
      }
    }

    if (!코드) return null;
    await 원격방상태보장하기(코드);

    const rowId = `${코드}_${unitType}_${participantNo}`;
    const coinsVal = Number(상세.coins ?? 상세.코인 ?? 상세.score ?? 500);
    const trainCountsVal = 학습카운트정규화(상세.train_counts ?? 상세.학습카운트 ?? 상세.learnCounts ?? 상세.learn_counts);
    const scoreAppliedVal = 점수반영정규화(상세.score_applied ?? 상세.학습점수반영);

    const 페이로드 = {
      id: rowId,
      room_code: 코드,
      unit_type: unitType,
      participant_no: participantNo,
      coins: Number.isFinite(coinsVal) ? coinsVal : 500,
      train_counts: trainCountsVal,
      score_applied: scoreAppliedVal,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from('customs_participants')
      .upsert(페이로드, { onConflict: 'id' })
      .select()
      .maybeSingle();

    if (error) {
      console.warn('참가자 저장 오류:', error.message, 페이로드);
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
      코드 = 방코드가져오기(arg1.방코드 || arg1.room_code || arg1.code);
      항목 = arg1;
    } else {
      코드 = 방코드가져오기(arg1);
      항목 = arg2;
    }

    const imgData = 항목 && (
      항목.image_data ||
      항목.이미지DataURL ||
      항목.imageData ||
      항목.dataUrl ||
      항목.image
    );
    if (!client || !코드 || !imgData) return null;

    await 원격방상태보장하기(코드);

    const 라벨 = String(
      항목.participant_label ||
      항목.주체라벨 ||
      항목.author_name ||
      항목.label ||
      '참가자'
    ).trim() || '참가자';

    const 키 = String(
      항목.participant_key ||
      항목.주체키 ||
      라벨
    ).trim() || 라벨;

    const 도형 = String(
      항목.shape_name ||
      항목.shape_type ||
      항목.도형 ||
      '원기둥'
    ).trim() || '원기둥';

    const 유형 = String(
      항목.data_type ||
      항목.source_type ||
      항목.유형 ||
      '물건'
    ).trim() || '물건';

    const 출처라벨 = String(
      항목.source_label ||
      항목.출처라벨 ||
      `${라벨} · ${유형}`
    ).trim();

    const 페이로드 = {
      room_code: 코드,
      participant_key: 키,
      participant_label: 라벨,
      shape_name: 도형,
      data_type: 유형,
      image_data: imgData,
      source_label: 출처라벨,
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