(function () {
  'use strict';

  const 저장소키 = 'shape_customs_ai_v3_state';
  const 방코드저장소키 = 'shape_customs_ai_v3_room_code';

  function 여섯자리코드생성() {
    if (typeof 새방코드생성 === 'function') {
      return 새방코드생성();
    }
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function 방코드정규화(값) {
    const s = String(값 || '').trim();
    return /^\d{6}$/.test(s) ? s : '';
  }

  function 방코드가져오기또는생성() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = 방코드정규화(params.get('방') || params.get('room') || params.get('code') || '');
      if (fromQuery) {
        localStorage.setItem(방코드저장소키, fromQuery);
        if (typeof 방코드저장하기 === 'function') 방코드저장하기(fromQuery);
        return fromQuery;
      }

      // 1) 교사 상태(저장소키)에 저장된 방 코드 우선 확인
      const savedStateRaw = localStorage.getItem(저장소키);
      if (savedStateRaw) {
        const savedState = JSON.parse(savedStateRaw);
        const stateRoom = 방코드정규화(savedState && savedState.방코드);
        if (stateRoom) {
          localStorage.setItem(방코드저장소키, stateRoom);
          if (typeof 방코드저장하기 === 'function') 방코드저장하기(stateRoom);
          return stateRoom;
        }
      }

      // 2) 별도 방 코드 키 확인
      const savedCode = 방코드정규화(localStorage.getItem(방코드저장소키) || '');
      if (savedCode) {
        if (typeof 방코드저장하기 === 'function') 방코드저장하기(savedCode);
        return savedCode;
      }

      // 3) supabase.js의 현재 저장된 방 코드 확인
      if (typeof 방코드가져오기 === 'function') {
        const supaCode = 방코드정규화(방코드가져오기(''));
        if (supaCode) {
          localStorage.setItem(방코드저장소키, supaCode);
          return supaCode;
        }
      }

      // 4) 정말 아무 코드도 없을 때만 최초 1회 생성
      const created = String(Math.floor(100000 + Math.random() * 900000));
      localStorage.setItem(방코드저장소키, created);
      if (typeof 방코드저장하기 === 'function') 방코드저장하기(created);
      return created;
    } catch (_) {
      return String(Math.floor(100000 + Math.random() * 900000));
    }
  }

  let 현재방코드 = 방코드가져오기또는생성();
  let 현재교사탭 = '설정';

  function 단위정규화(값) {
    if (값 === '학생 개인별' || 값 === '개인' || 값 === 'personal' || 값 === 'student') {
      return '학생 개인별';
    }
    return '모둠별';
  }

  function 도형이름정규화(값) {
    const s = String(값 || '').trim();
    if (s.includes('원뿔') || s.toLowerCase() === 'cone') return '원뿔';
    if (s.includes('구') || s.toLowerCase() === 'sphere') return '구';
    return '원기둥';
  }

  function 빈학습카운트() {
    return {
      원기둥: { 물건: 0, 그림: 0, '3D': 0 },
      원뿔: { 물건: 0, 그림: 0, '3D': 0 },
      구: { 물건: 0, 그림: 0, '3D': 0 }
    };
  }

  function 빈참여자객체(코인 = 500) {
    return {
      코인: Number(코인 ?? 500),
      학습카운트: 빈학습카운트(),
      학습점수반영: { 원기둥: 0, 원뿔: 0, 구: 0 }
    };
  }

  function 기본상태생성(방코드) {
    return {
      방코드,
      교사PIN: '1234',
      현재단계: 1,
      활동단위: '모둠별',
      모둠수: 6,
      학생수: 24,
      통과기준선: 85,
      사전학습비중: 40,
      기준배포URL: '',
      참여자데이터: {},
      학생모둠배정: {},
      모둠별학생배정사용: false,
      수집갤러리: [],
      단계해금: { 이단계: false, 삼단계: false },
      삼단계설정: { 활동단위: '모둠별', 문항수: 2, 현재순서번호: 1, 현재순서진행문항: 0 },
      삼단계현재문항: null
    };
  }

  let 상태 = 기본상태생성(현재방코드);

  function 삼단계점수적립대상구하기(점수단위override = null) {
    const 초기단위 = 단위정규화(상태.활동단위 || '모둠별');
    const 삼단계단위 = 단위정규화(점수단위override || 상태.삼단계설정.활동단위 || 초기단위);

    if (초기단위 === '모둠별' && 삼단계단위 === '학생 개인별') {
      return { 적립단위: '모둠별', 모둠합산여부: true };
    }
    if (삼단계단위 === '모둠별') {
      return { 적립단위: '모둠별', 모둠합산여부: false };
    }
    return { 적립단위: '학생 개인별', 모둠합산여부: false };
  }

  function 원격행참여자반영(행) {
    if (!행) return;
    const rawUnit = 행.unit_type ?? 행.단위 ?? 행.unit ?? 'group';
    const 단위 = 단위정규화(rawUnit);
    const 번호 = Math.max(1, parseInt(행.unit_key ?? 행.participant_no ?? 행.번호 ?? 1, 10) || 1);
    const 키 = `${단위}_${번호}`;
    const 기존 = 상태.참여자데이터[키] || 빈참여자객체(500);
    const rawCounts = 행.learn_counts || 행.train_counts || 행.학습카운트 || 기존.학습카운트;
    const 카운트 = 빈학습카운트();
    ['원기둥', '원뿔', '구'].forEach((도형) => {
      ['물건', '그림', '3D'].forEach((유형) => {
        카운트[도형][유형] = Number((rawCounts && rawCounts[도형] && rawCounts[도형][유형]) || 0);
      });
    });

    상태.참여자데이터[키] = {
      코인: Number(행.score ?? 행.coins ?? 행.코인 ?? 기존.코인 ?? 500),
      학습카운트: 카운트,
      학습점수반영: 기존.학습점수반영 || { 원기둥: 0, 원뿔: 0, 구: 0 }
    };
  }

  function 원격갤러리항목변환(항목) {
    if (!항목 || typeof 항목 !== 'object') return null;
    const img = 항목.image_data || 항목.이미지DataURL || 항목.imageData || '';
    if (!img) return null;
    return {
      id: 항목.id || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      주체라벨: 항목.author_name || 항목.주체라벨 || 항목.participant_label || '참가자',
      도형: 도형이름정규화(항목.shape_type || 항목.도형 || 항목.shape_name),
      유형: 항목.source_type || 항목.유형 || 항목.data_type || '물건',
      이미지DataURL: img
    };
  }

  async function 불러오기() {
    let 이전방코드 = '';
    try {
      const saved = localStorage.getItem(저장소키);
      if (saved) {
        const parsed = JSON.parse(saved);
        이전방코드 = 방코드정규화(parsed.방코드 || '');
      }
    } catch (_) {}

    const urlCode = (() => {
      try {
        const params = new URLSearchParams(window.location.search);
        return 방코드정규화(params.get('방') || params.get('room') || params.get('code') || '');
      } catch (_) {
        return '';
      }
    })();

    if (urlCode) {
      현재방코드 = urlCode;
    } else if (방코드정규화(상태.방코드)) {
      현재방코드 = 방코드정규화(상태.방코드);
    }

    const 같은방유지 = !이전방코드 || 이전방코드 === 현재방코드;

    try {
      const saved = localStorage.getItem(저장소키);
      if (saved) {
        const parsed = JSON.parse(saved);
        상태 = {
          ...기본상태생성(현재방코드),
          ...parsed,
          방코드: 현재방코드,
          활동단위: 단위정규화(parsed.활동단위 || 상태.활동단위),
          학생모둠배정: { ...상태.학생모둠배정, ...(parsed.학생모둠배정 || {}) },
          단계해금: 같은방유지 ? { ...상태.단계해금, ...(parsed.단계해금 || {}) } : { 이단계: false, 삼단계: false },
          삼단계설정: {
            ...상태.삼단계설정,
            ...(parsed.삼단계설정 || {}),
            활동단위: 단위정규화((parsed.삼단계설정 && parsed.삼단계설정.활동단위) || 상태.삼단계설정.활동단위)
          },
          참여자데이터: 같은방유지 ? (parsed.참여자데이터 || {}) : {},
          수집갤러리: 같은방유지 && Array.isArray(parsed.수집갤러리) ? parsed.수집갤러리 : [],
          삼단계현재문항: 같은방유지 ? (parsed.삼단계현재문항 || null) : null
        };
      }
    } catch (_) {}

    if (typeof 방코드저장하기 === 'function') {
      방코드저장하기(현재방코드);
    }

    if (typeof 수파베이스초기화 === 'function' && 수파베이스초기화()) {
      try {
        if (typeof 원격방상태보장하기 === 'function') {
          await 원격방상태보장하기(현재방코드, 상태);
        }
      } catch (_) {}

      try {
        const 방 = typeof 원격방상태불러오기 === 'function' ? await 원격방상태불러오기(현재방코드) : null;
        if (방) {
          if (방.unit_mode) 상태.활동단위 = 단위정규화(방.unit_mode);
          if (typeof 방.group_count === 'number' && 방.group_count >= 1) 상태.모둠수 = 방.group_count;
          if (typeof 방.pass_score === 'number' && 방.pass_score >= 1) 상태.통과기준선 = 방.pass_score;
          if (Number(방.stage) >= 2) 상태.단계해금.이단계 = true;
          if (Number(방.stage) >= 3) {
            상태.단계해금.이단계 = true;
            상태.단계해금.삼단계 = true;
          }
          const q = 방.current_question;
          if (q && typeof q === 'object') {
            if (q._roomMeta) {
              const m = q._roomMeta;
              if (typeof m.학생수 === 'number' && m.학생수 >= 1) 상태.학생수 = m.학생수;
              if (typeof m.모둠별학생배정사용 === 'boolean') 상태.모둠별학생배정사용 = m.모둠별학생배정사용;
              if (m.학생모둠배정 && typeof m.학생모둠배정 === 'object') {
                상태.학생모둠배정 = { ...상태.학생모둠배정, ...m.학생모둠배정 };
              }
              if (m.삼단계설정 && typeof m.삼단계설정 === 'object') {
                상태.삼단계설정 = {
                  ...상태.삼단계설정,
                  ...m.삼단계설정,
                  활동단위: 단위정규화(m.삼단계설정.활동단위 || 상태.삼단계설정.활동단위)
                };
              }
            }
            if (q.출제도형 || q.image_data || q.이미지DataURL) {
              상태.삼단계현재문항 = q;
              교사현재문항 = q;
            }
          }
        }
      } catch (_) {}

      try {
        const 참여자목록 = typeof 원격참가자목록불러오기 === 'function'
          ? await 원격참가자목록불러오기(현재방코드)
          : [];
        if (Array.isArray(참여자목록)) {
          참여자목록.forEach(원격행참여자반영);
        }
      } catch (_) {}

      try {
        const 갤러리목록 = typeof 원격갤러리불러오기 === 'function' ? await 원격갤러리불러오기(현재방코드) : [];
        if (Array.isArray(갤러리목록)) {
          const 변환 = 갤러리목록.map(원격갤러리항목변환).filter(Boolean).reverse();
          if (변환.length > 0) {
            const 맵 = new Map();
            (상태.수집갤러리 || []).forEach((g) => {
              const j = 원격갤러리항목변환(g);
              if (j) 맵.set(j.id, j);
            });
            변환.forEach((g) => 맵.set(g.id, g));
            상태.수집갤러리 = Array.from(맵.values()).slice(-60);
          }
        }
      } catch (_) {}
    }

    try {
      localStorage.setItem(저장소키, JSON.stringify(상태));
      localStorage.setItem(방코드저장소키, 현재방코드);
    } catch (_) {}
  }

  function 저장하기(원격동기화 = true, 문항객체 = undefined) {
    상태.방코드 = 현재방코드;
    if (typeof 방코드저장하기 === 'function') {
      방코드저장하기(현재방코드);
    }
    try {
      const 경량갤러리 = (상태.수집갤러리 || []).slice(-30);
      localStorage.setItem(저장소키, JSON.stringify({
        ...상태,
        수집갤러리: 경량갤러리
      }));
      localStorage.setItem(방코드저장소키, 현재방코드);
    } catch (_) {}

    if (원격동기화 && typeof 원격방상태저장하기 === 'function') {
      try {
        if (문항객체 !== undefined) {
          원격방상태저장하기(상태, 문항객체);
        } else {
          원격방상태저장하기(상태);
        }
      } catch (_) {}
    }
  }

  async function 참가자점수저장하기(단위, 번호, 데이터객체) {
    const 정규단위 = 단위정규화(단위);
    const 정제번호 = Math.max(1, parseInt(번호, 10) || 1);
    const 키 = `${정규단위}_${정제번호}`;
    상태.참여자데이터[키] = 데이터객체;
    저장하기(false);

    if (typeof 원격참가자저장하기 === 'function') {
      try {
        await 원격참가자저장하기(정규단위, 정제번호, 데이터객체);
      } catch (_) {}
    }
  }

  async function 삼단계카훗문항출제하기(문항정보) {
    const 출제문항 = {
      id: `q_${Date.now()}`,
      도형: 도형이름정규화(문항정보.도형),
      정답: 문항정보.정답,
      출처유형: 문항정보.출처유형 || '3D',
      제목: 문항정보.제목 || `${문항정보.도형} 검수 퀴즈`,
      이미지DataURL: 문항정보.이미지DataURL || null,
      적립규칙: 삼단계점수적립대상구하기(),
      출제시각: new Date().toISOString()
    };
    상태.삼단계현재문항 = 출제문항;
    상태.단계해금.이단계 = true;
    상태.단계해금.삼단계 = true;
    저장하기(true, 출제문항);
    return 출제문항;
  }

  window.교사삼단계출제 = 삼단계카훗문항출제하기;
  window.교사점수적립대상구하기 = 삼단계점수적립대상구하기;

  function 기준URL() {
    const u = (상태.기준배포URL || '').trim();
    if (/^https?:\/\//i.test(u)) return u.split('?')[0];
    if (/^https?:\/\//i.test(window.location.href)) {
      return window.location.href.replace(/teacher\.html.*$/i, 'index.html').split('?')[0];
    }
    return '';
  }

  function QR그리기(id, url) {
    const box = document.getElementById(id);
    if (!box) return;
    box.innerHTML = '';

    const qrText = String(url || '').trim();
    if (!qrText) {
      box.innerHTML = '<span class="text-xs text-slate-400">https:// 주소를 입력하세요</span>';
      return;
    }

    if (qrText.length > 700) {
      box.innerHTML = '<span class="text-xs text-rose-600 font-bold">접속 주소가 너무 길어 QR을 만들 수 없습니다.</span>';
      return;
    }

    if (window.QRCode) {
      try {
        const level =
          (window.QRCode.CorrectLevel && (window.QRCode.CorrectLevel.L || window.QRCode.CorrectLevel.M)) ||
          undefined;
        const options = { text: qrText, width: 150, height: 150 };
        if (level !== undefined) options.correctLevel = level;
        new QRCode(box, options);
        return;
      } catch (_) {
        box.innerHTML = '';
      }
    }

    const img = document.createElement('img');
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(qrText)}`;
    img.alt = '접속 QR 코드';
    img.width = 150;
    img.height = 150;
    img.className = 'w-[150px] h-[150px] object-contain rounded-lg';
    img.onerror = () => {
      box.innerHTML = '<span class="text-xs text-rose-600 font-bold">QR 생성 중 오류가 발생했습니다.</span>';
    };
    box.appendChild(img);
  }

  function 학생모둠배정초기화채우기(덮어쓰기 = false) {
    const 총학생수 = Math.max(1, Math.min(40, parseInt(상태.학생수, 10) || 24));
    const 총모둠수 = Math.max(1, Math.min(12, parseInt(상태.모둠수, 10) || 6));
    if (!상태.학생모둠배정 || typeof 상태.학생모둠배정 !== 'object') {
      상태.학생모둠배정 = {};
    }
    for (let s = 1; s <= 총학생수; s++) {
      const 기존 = parseInt(상태.학생모둠배정[String(s)], 10);
      if (덮어쓰기 || isNaN(기존) || 기존 < 1 || 기존 > 총모둠수) {
        상태.학생모둠배정[String(s)] = Math.min(총모둠수, Math.floor(((s - 1) * 총모둠수) / 총학생수) + 1);
      }
    }
  }

  function 모둠별학생목록문자열가져오기(모둠번호) {
    const 총학생수 = Math.max(1, Math.min(40, parseInt(상태.학생수, 10) || 24));
    const 번호들 = [];
    for (let s = 1; s <= 총학생수; s++) {
      if ((parseInt(상태.학생모둠배정[String(s)], 10) || 1) === 모둠번호) {
        번호들.push(s);
      }
    }
    return 번호들.join(', ');
  }

  function 학생번호문자열파싱(입력문자열, 최대학생수) {
    const 결과 = [];
    const 추가됨 = new Set();
    String(입력문자열 || '')
      .split(/[,\s]+/)
      .map((토큰) => 토큰.trim())
      .filter(Boolean)
      .forEach((토큰) => {
        const 범위매치 = 토큰.match(/^(\d+)\s*[-~]\s*(\d+)$/);
        if (범위매치) {
          let 시작 = parseInt(범위매치[1], 10);
          let 끝 = parseInt(범위매치[2], 10);
          if (시작 > 끝) {
            const 임시 = 시작;
            시작 = 끝;
            끝 = 임시;
          }
          for (let n = 시작; n <= 끝; n++) {
            if (n >= 1 && n <= 최대학생수 && !추가됨.has(n)) {
              추가됨.add(n);
              결과.push(n);
            }
          }
        } else if (/^\d+$/.test(토큰)) {
          const n = parseInt(토큰, 10);
          if (n >= 1 && n <= 최대학생수 && !추가됨.has(n)) {
            추가됨.add(n);
            결과.push(n);
          }
        }
      });
    return 결과;
  }

  function 모둠입력칸반영(모둠번호, 입력문자열) {
    const 총학생수 = Math.max(1, Math.min(40, parseInt(상태.학생수, 10) || 24));
    const 총모둠수 = Math.max(1, Math.min(12, parseInt(상태.모둠수, 10) || 6));
    const 선택된학생들 = 학생번호문자열파싱(입력문자열, 총학생수);

    if (!상태.학생모둠배정 || typeof 상태.학생모둠배정 !== 'object') {
      상태.학생모둠배정 = {};
    }

    for (let s = 1; s <= 총학생수; s++) {
      if ((parseInt(상태.학생모둠배정[String(s)], 10) || 1) === 모둠번호 && !선택된학생들.includes(s)) {
        상태.학생모둠배정[String(s)] = 모둠번호 === 1 ? Math.min(2, 총모둠수) : 1;
      }
    }

    선택된학생들.forEach((s) => {
      상태.학생모둠배정[String(s)] = 모둠번호;
    });

    저장하기(true);
  }

  function 렌더학생모둠배정() {
    const 래퍼 = document.getElementById('영역_학생모둠배정');
    const 체크박스 = document.getElementById('체크_모둠별학생배정');
    const 자동배정btn = document.getElementById('버튼_순차모둠자동배정');
    const 토글영역 = document.getElementById('토글_모둠별번호입력영역');
    const 목록El = document.getElementById('목록_학생모둠배정');
    if (!래퍼 || !체크박스 || !토글영역 || !목록El) return;

    const 모둠별여부 = 단위정규화(상태.활동단위) === '모둠별';
    래퍼.classList.toggle('hidden', !모둠별여부);
    if (!모둠별여부) return;

    학생모둠배정초기화채우기(false);

    const 사용중 = !!상태.모둠별학생배정사용;
    체크박스.checked = 사용중;
    토글영역.classList.toggle('hidden', !사용중);
    if (자동배정btn) {
      자동배정btn.classList.toggle('hidden', !사용중);
    }

    if (!사용중) return;

    const 총모둠수 = Math.max(1, Math.min(12, parseInt(상태.모둠수, 10) || 6));
    let html = '';
    for (let g = 1; g <= 총모둠수; g++) {
      const 기본번호문자열 = 모둠별학생목록문자열가져오기(g);
      html += `
        <div class="flex items-center gap-2.5 bg-white px-3 py-2 rounded-xl border border-slate-200">
          <span class="shrink-0 font-bold text-xs sm:text-sm text-indigo-700 w-14">${g}모둠</span>
          <input
            type="text"
            data-group-no="${g}"
            value="${기본번호문자열}"
            placeholder="예: 1, 2, 3 또는 1~4"
            class="입력_모둠별학생번호 flex-1 bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:outline-none rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-800"
          />
        </div>
      `;
    }
    목록El.innerHTML = html;

    목록El.querySelectorAll('.입력_모둠별학생번호').forEach((input) => {
      input.onchange = (e) => {
        const gNo = parseInt(e.target.dataset.groupNo, 10) || 1;
        모둠입력칸반영(gNo, e.target.value);
        렌더학생모둠배정();
      };
    });
  }

  let 교사현재문항 = null;
  let 교사대표답OX = null;

  function 탭패널동기화() {
    ['설정', '자료확인', '3단계전환'].forEach((t) => {
      const panel = document.getElementById(`교사패널_${t}`);
      if (!panel) return;
      const isTarget = t === 현재교사탭;
      panel.classList.toggle('hidden', !isTarget);
      if (t === '설정') {
        panel.classList.toggle('grid', isTarget);
      }
    });

    const 퀴즈패널 = document.getElementById('교사패널_3단계퀴즈진행');
    if (퀴즈패널) {
      const 표시여부 = 현재교사탭 === '3단계전환' && Boolean(상태.단계해금 && 상태.단계해금.삼단계);
      퀴즈패널.classList.toggle('hidden', !표시여부);
    }
  }

  function 교사3단계화면렌더() {
    탭패널동기화();
    const 패널 = document.getElementById('교사패널_3단계퀴즈진행');
    if (!패널 || 패널.classList.contains('hidden')) return;

    const 단위 = 단위정규화(상태.삼단계설정.활동단위 || 상태.활동단위);
    const 최대 = 단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
    const 순서번호 = (((상태.삼단계설정.현재순서번호 || 1) - 1) % Math.max(1, 최대)) + 1;
    const 대표라벨 = 단위 === '모둠별' ? `${순서번호}모둠` : `${순서번호}번 학생`;

    const 진행배지 = document.getElementById('교사_3단계진행배지');
    if (진행배지) {
      const 진행문항 = (상태.삼단계설정.현재순서진행문항 || 0) + 1;
      진행배지.textContent = `현재 차례: ${대표라벨} (${진행문항} / ${상태.삼단계설정.문항수 || 2}문항)`;
    }
    const 대표라벨El = document.getElementById('교사_대표학생라벨');
    if (대표라벨El) 대표라벨El.textContent = 대표라벨;

    const 목록El = document.getElementById('교사_실시간제출목록');
    const 건수El = document.getElementById('교사_실시간제출건수');
    const 제출목록 = (교사현재문항 && Array.isArray(교사현재문항.동시제출목록)) ? 교사현재문항.동시제출목록 : [];
    if (건수El) 건수El.textContent = `${제출목록.length}건 제출`;
    if (목록El) {
      목록El.innerHTML = 제출목록.length > 0
        ? 제출목록.map((item) => `
            <div class="bg-white px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between">
              <span class="font-bold text-slate-800">${item.주체라벨}</span>
              <span class="font-bold ${item.선택OX === 'O' ? 'text-emerald-600' : 'text-rose-600'}">${item.선택OX}</span>
            </div>
          `).join('')
        : '<p class="text-slate-400 bg-white p-3 rounded-xl border border-slate-200">아직 제출된 답안이 없습니다.</p>';
    }
  }

  function 렌더교사화면() {
    탭패널동기화();

    const 단위 = 단위정규화(상태.활동단위);
    const 활동단위El = document.getElementById('설정_활동단위');
    if (활동단위El) 활동단위El.value = 단위;

    const 모둠수El = document.getElementById('설정_모둠수');
    if (모둠수El) 모둠수El.value = 상태.모둠수;

    const 학생수El = document.getElementById('설정_학생수');
    if (학생수El) 학생수El.value = 상태.학생수;

    const 기준선El = document.getElementById('설정_통과기준선');
    if (기준선El) 기준선El.value = 상태.통과기준선;

    const 기준선라벨El = document.getElementById('라벨_설정통과기준선');
    if (기준선라벨El) 기준선라벨El.textContent = `${상태.통과기준선}%`;

    const 비중El = document.getElementById('설정_사전학습비중');
    if (비중El) 비중El.value = 상태.사전학습비중;

    const 비중라벨El = document.getElementById('라벨_설정사전비중');
    if (비중라벨El) 비중라벨El.textContent = `${상태.사전학습비중}%`;

    const 배포URLEl = document.getElementById('입력_기준배포URL');
    if (배포URLEl) 배포URLEl.value = 상태.기준배포URL || '';

    const 방코드표시El = document.getElementById('표시_교사방코드');
    if (방코드표시El) {
      방코드표시El.textContent = 현재방코드;
    }

    const 학생이동링크El = document.getElementById('링크_학생화면이동');
    if (학생이동링크El) {
      학생이동링크El.href = `./index.html?방=${encodeURIComponent(현재방코드)}`;
    }

    const 삼단계학생수입력 = document.getElementById('설정_3단계학생수');
    if (삼단계학생수입력) {
      삼단계학생수입력.value = 상태.학생수;
    }

    const 최대 = 단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
    const 순위 = [];
    for (let i = 1; i <= 최대; i++) {
      const d = 상태.참여자데이터[`${단위}_${i}`] || 빈참여자객체(500);
      const 합 = (s) => {
        const c = (d.학습카운트 && d.학습카운트[s]) || {};
        return (c.물건 || 0) + (c.그림 || 0) + (c['3D'] || 0);
      };
      순위.push({
        라벨: 단위 === '모둠별' ? `${i}모둠` : `${i}번 학생`,
        코인: Number(d.코인 ?? 500),
        원기둥: 합('원기둥'),
        원뿔: 합('원뿔'),
        구: 합('구')
      });
    }
    순위.sort((a, b) => b.코인 - a.코인);

    const 현황표El = document.getElementById('목록_참여자현황표');
    if (현황표El) {
      현황표El.innerHTML = 순위.map((r, idx) => `
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1">
          <div class="flex justify-between font-bold text-sm">
            <span>${idx + 1}위 · ${r.라벨}</span>
            <span class="text-amber-600">🪙 ${r.코인} 코인</span>
          </div>
          <div class="text-xs text-slate-600 flex justify-between">
            <span>원기둥 ${r.원기둥}장</span><span>원뿔 ${r.원뿔}장</span><span>구 ${r.구}장</span>
          </div>
        </div>
      `).join('');
    }

    const 갤러리정규목록 = (상태.수집갤러리 || []).map(원격갤러리항목변환).filter(Boolean).reverse();
    const 갤러리El = document.getElementById('그리드_입력자료갤러리');
    if (갤러리El) {
      갤러리El.innerHTML = 갤러리정규목록.map((g) => `
        <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <img src="${g.이미지DataURL}" alt="${g.도형}" class="w-full aspect-square object-cover bg-slate-900" />
          <div class="p-2 text-[11px]">
            <div class="font-bold truncate">${g.도형} (${g.유형})</div>
            <div class="text-slate-500 truncate">${g.주체라벨}</div>
          </div>
        </div>
      `).join('') || '<p class="col-span-full text-xs text-slate-400 py-6 text-center">수집된 이미지가 없습니다.</p>';
    }

    const base = 기준URL();
    const 단위코드 = 단위 === '모둠별' ? '모둠' : '개인';
    const 시작링크 = base
      ? `${base}?방=${encodeURIComponent(현재방코드)}&단계=1&단위=${encodeURIComponent(단위코드)}&수=${최대}&기준=${상태.통과기준선}`
      : '';
    const 시작링크El = document.getElementById('입력_시작학생링크');
    if (시작링크El) 시작링크El.value = 시작링크;
    QR그리기('박스_시작QR코드', 시작링크);

    const 삼단위 = 단위정규화(상태.삼단계설정.활동단위);
    const 삼단위코드 = 삼단위 === '모둠별' ? '모둠' : '개인';
    const 삼최대 = 삼단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
    const 삼링크 = base
      ? `${base}?방=${encodeURIComponent(현재방코드)}&단계=3&단위=${encodeURIComponent(삼단위코드)}&수=${삼최대}`
      : '';
    const 삼링크El = document.getElementById('입력_3단계학생링크');
    if (삼링크El) 삼링크El.value = 삼링크;
    QR그리기('박스_3단계QR코드', 삼링크);

    렌더학생모둠배정();
    교사3단계화면렌더();
  }

  let 구독해제함수 = null;

  async function 실시간구독재연결() {
    if (typeof 구독해제함수 === 'function') {
      try { 구독해제함수(); } catch (_) {}
      구독해제함수 = null;
    }
    if (typeof 실시간방구독하기 === 'function') {
      구독해제함수 = await 실시간방구독하기(현재방코드, {
        onRoomUpdate: (원격방) => {
          if (!원격방) return;
          const q = 원격방.current_question;
          if (q && (q.출제도형 || Array.isArray(q.동시제출목록))) {
            교사현재문항 = q;
            상태.삼단계현재문항 = q;
          }
          교사3단계화면렌더();
        },
        onParticipantUpdate: (행) => {
          if (!행) return;
          원격행참여자반영(행);
          렌더교사화면();
        },
        onGalleryInsert: (항목) => {
          const 변환 = 원격갤러리항목변환(항목);
          if (!변환) return;
          const 이미있음 = (상태.수집갤러리 || []).some((g) => g.id && 변환.id && g.id === 변환.id);
          if (!이미있음) {
            상태.수집갤러리.push(변환);
            렌더교사화면();
          }
        }
      });
    }
  }

  window.onload = async function () {
    현재방코드 = 방코드가져오기또는생성();
    상태 = 기본상태생성(현재방코드);
    await 불러오기();

    // 원격에 이미 방이 있으면 기존 데이터를 보존하고, 없을 때만 새 방을 생성
    const 기존방 = (typeof 원격방상태불러오기 === 'function')
      ? await 원격방상태불러오기(현재방코드)
      : null;
    if (!기존방 && typeof 원격방상태보장하기 === 'function') {
      await 원격방상태보장하기(현재방코드, 상태);
    }

    const 초기방코드표시 = document.getElementById('표시_교사방코드');
    if (초기방코드표시) 초기방코드표시.textContent = 현재방코드;

    const 학생이동링크El = document.getElementById('링크_학생화면이동');
    if (학생이동링크El) {
      학생이동링크El.href = `./index.html?방=${encodeURIComponent(현재방코드)}`;
    }

    document.getElementById('버튼_교사PIN확인').onclick = () => {
      const val = document.getElementById('입력_교사PIN').value.trim();
      if (val === 상태.교사PIN) {
        document.getElementById('영역_교사PIN잠금').classList.add('hidden');
        document.getElementById('영역_교사관리본문').classList.remove('hidden');
        렌더교사화면();
      } else {
        document.getElementById('오류_교사PIN').classList.remove('hidden');
      }
    };

    document.querySelectorAll('.탭_교사내부').forEach((btn) => {
      btn.onclick = () => {
        const tab = btn.dataset.ttab;
        현재교사탭 = tab;
        document.querySelectorAll('.탭_교사내부').forEach((b) => {
          b.className = `탭_교사내부 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm ${b === btn ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`;
        });
        렌더교사화면();
      };
    });

    const 새방코드버튼 = document.getElementById('버튼_새방코드발급');
    if (새방코드버튼) {
      새방코드버튼.onclick = async () => {
        let 새코드 = 여섯자리코드생성();
        while (새코드 === 현재방코드) {
          새코드 = 여섯자리코드생성();
        }
        현재방코드 = 새코드;
        상태 = {
          ...기본상태생성(새코드),
          교사PIN: 상태.교사PIN,
          활동단위: 상태.활동단위,
          모둠수: 상태.모둠수,
          학생수: 상태.학생수,
          통과기준선: 상태.통과기준선,
          사전학습비중: 상태.사전학습비중,
          기준배포URL: 상태.기준배포URL,
          학생모둠배정: 상태.학생모둠배정,
          모둠별학생배정사용: 상태.모둠별학생배정사용
        };
        교사현재문항 = null;
        교사대표답OX = null;

        document.getElementById('교사_3단계대표판정영역')?.classList.add('hidden');
        document.getElementById('교사_대표정오체크영역')?.classList.add('hidden');
        document.getElementById('교사_실제정답선택창')?.classList.add('hidden');
        document.getElementById('교사_3단계문제이미지')?.classList.add('hidden');
        document.getElementById('교사_3단계문제대기')?.classList.remove('hidden');
        document.getElementById('교사_3단계최종순위영역')?.classList.add('hidden');

        if (typeof 방코드저장하기 === 'function') {
          방코드저장하기(새코드);
        }
        저장하기(false, null);

        if (typeof 원격방상태보장하기 === 'function') {
          try { await 원격방상태보장하기(새코드, 상태); } catch (_) {}
        }
        if (typeof 원격방상태저장하기 === 'function') {
          try { await 원격방상태저장하기(상태, null); } catch (_) {}
        }

        await 실시간구독재연결();
        렌더교사화면();
      };
    }

    document.getElementById('설정_활동단위').onchange = (e) => {
      상태.활동단위 = 단위정규화(e.target.value);
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('설정_모둠수').onchange = (e) => {
      상태.모둠수 = Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 6));
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('설정_학생수').onchange = (e) => {
      const s = Math.max(1, Math.min(40, parseInt(e.target.value, 10) || 24));
      상태.학생수 = s;
      const 삼단계학생수입력 = document.getElementById('설정_3단계학생수');
      if (삼단계학생수입력) 삼단계학생수입력.value = s;
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('체크_모둠별학생배정').onchange = (e) => {
      상태.모둠별학생배정사용 = !!e.target.checked;
      if (상태.모둠별학생배정사용) 학생모둠배정초기화채우기(false);
      저장하기(true);
      렌더학생모둠배정();
    };
    document.getElementById('버튼_순차모둠자동배정').onclick = () => {
      학생모둠배정초기화채우기(true);
      저장하기(true);
      렌더학생모둠배정();
    };
    document.getElementById('설정_통과기준선').oninput = (e) => {
      상태.통과기준선 = parseInt(e.target.value, 10);
      document.getElementById('라벨_설정통과기준선').textContent = `${상태.통과기준선}%`;
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('설정_사전학습비중').oninput = (e) => {
      상태.사전학습비중 = parseInt(e.target.value, 10);
      document.getElementById('라벨_설정사전비중').textContent = `${상태.사전학습비중}%`;
      저장하기(true);
    };
    document.getElementById('입력_기준배포URL').oninput = (e) => {
      상태.기준배포URL = e.target.value;
      저장하기(false);
      렌더교사화면();
    };
    document.getElementById('버튼_PIN변경저장').onclick = () => {
      const p = document.getElementById('설정_새PIN').value.trim();
      if (/^\d{4}$/.test(p)) {
        상태.교사PIN = p;
        저장하기(true);
        document.getElementById('설정_새PIN').value = '';
      }
    };
    document.getElementById('버튼_전체데이터초기화').onclick = () => {
      localStorage.removeItem(저장소키);
      localStorage.removeItem(방코드저장소키);
      location.reload();
    };
    document.getElementById('버튼_교사2단계해금').onclick = () => {
      상태.단계해금.이단계 = true;
      상태.현재단계 = 2;
      저장하기(true);
      location.href = `./index.html?방=${encodeURIComponent(현재방코드)}`;
    };
    document.getElementById('설정_3단계활동단위').onchange = (e) => {
      상태.삼단계설정.활동단위 = 단위정규화(e.target.value);
      document.getElementById('박스_3단계개인학생수').classList.toggle('hidden', 상태.삼단계설정.활동단위 !== '학생 개인별');
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('설정_3단계학생수').onchange = (e) => {
      상태.학생수 = Math.max(1, Math.min(40, parseInt(e.target.value, 10) || 24));
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('설정_3단계문항수').onchange = (e) => {
      상태.삼단계설정.문항수 = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 2));
      저장하기(true);
    };
    document.getElementById('버튼_3단계시작확정').onclick = () => {
      상태.단계해금.이단계 = true;
      상태.단계해금.삼단계 = true;
      상태.현재단계 = 3;
      상태.삼단계설정.현재순서번호 = 1;
      상태.삼단계설정.현재순서진행문항 = 0;
      저장하기(true);
      교사3단계화면렌더();
      document.getElementById('교사패널_3단계퀴즈진행')?.scrollIntoView({ behavior: 'smooth' });
    };
    document.getElementById('버튼_시작링크복사').onclick = () => {
      const el = document.getElementById('입력_시작학생링크');
      el.select();
      document.execCommand('copy');
    };
    document.getElementById('버튼_3단계링크복사').onclick = () => {
      const el = document.getElementById('입력_3단계학생링크');
      el.select();
      document.execCommand('copy');
    };

    async function 교사정답기준채점실행(확정정답OX, 대표답맞음여부) {
      if (!교사현재문항) return;
      const 단위 = 단위정규화(상태.삼단계설정.활동단위 || 상태.활동단위);
      const 대표번호 = Math.max(1, parseInt(교사현재문항.발표자번호, 10) || 1);
      const 적립규칙 = 삼단계점수적립대상구하기(단위);
      const 대표단위 = 적립규칙.적립단위;

      if (대표답맞음여부) {
        const 대표키 = `${대표단위}_${대표번호}`;
        const 대표데이터 = 상태.참여자데이터[대표키] || 빈참여자객체(500);
        대표데이터.코인 = (Number(대표데이터.코인) || 500) + 20;
        await 참가자점수저장하기(대표단위, 대표번호, 대표데이터);
      }

      const 제출목록 = Array.isArray(교사현재문항.동시제출목록) ? 교사현재문항.동시제출목록 : [];
      for (const 제출 of 제출목록) {
        if (제출.선택OX === 확정정답OX) {
          let 대상단위 = 단위 === '모둠별' ? '모둠별' : '학생 개인별';
          let 대상번호 = Math.max(1, parseInt(제출.번호, 10) || 1);
          if (적립규칙.모둠합산여부) {
            대상단위 = '모둠별';
            대상번호 = parseInt(제출.모둠번호 || 상태.학생모둠배정[String(제출.번호)] || 1, 10) || 1;
          }
          const 키 = `${대상단위}_${대상번호}`;
          const 기존 = 상태.참여자데이터[키] || 빈참여자객체(500);
          기존.코인 = (Number(기존.코인) || 500) + 10;
          await 참가자점수저장하기(대상단위, 대상번호, 기존);
        }
      }

      상태.삼단계설정.현재순서진행문항 = (상태.삼단계설정.현재순서진행문항 || 0) + 1;
      const 최대 = 단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
      if (상태.삼단계설정.현재순서진행문항 >= (상태.삼단계설정.문항수 || 2)) {
        상태.삼단계설정.현재순서진행문항 = 0;
        상태.삼단계설정.현재순서번호 = ((상태.삼단계설정.현재순서번호 || 1) % Math.max(1, 최대)) + 1;
      }

      교사현재문항 = null;
      교사대표답OX = null;
      상태.삼단계현재문항 = null;
      document.getElementById('교사_3단계대표판정영역')?.classList.add('hidden');
      document.getElementById('교사_대표정오체크영역')?.classList.add('hidden');
      document.getElementById('교사_실제정답선택창')?.classList.add('hidden');
      document.getElementById('교사_3단계문제이미지')?.classList.add('hidden');
      document.getElementById('교사_3단계문제대기')?.classList.remove('hidden');

      저장하기(true, null);
      렌더교사화면();
    }

    document.querySelectorAll('.교사_버튼_문항출제').forEach((btn) => {
      btn.onclick = async () => {
        const 출제도형 = 도형이름정규화(btn.dataset.tqshape);
        const 갤러리정규 = (상태.수집갤러리 || []).map(원격갤러리항목변환).filter(Boolean);
        const 도형일치 = 갤러리정규.filter((g) => g.도형 === 출제도형);
        const 후보군 = 도형일치.length > 0 ? 도형일치 : 갤러리정규;
        const 선택자료 = 후보군.length > 0
          ? 후보군[Math.floor(Math.random() * 후보군.length)]
          : {
              주체라벨: '기본 샘플',
              도형: 출제도형,
              유형: '샘플',
              이미지DataURL: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='260'><rect width='100%25' height='100%25' fill='%230f172a'/><text x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23ffffff' font-size='32' font-family='sans-serif'>${encodeURIComponent(출제도형)}</text></svg>`
            };

        const 단위 = 단위정규화(상태.삼단계설정.활동단위 || 상태.활동단위);
        const 최대 = 단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
        const 발표자번호 = (((상태.삼단계설정.현재순서번호 || 1) - 1) % Math.max(1, 최대)) + 1;
        const 발표자라벨 = 단위 === '모둠별' ? `${발표자번호}모둠` : `${발표자번호}번 학생`;

        교사현재문항 = {
          출제도형,
          이미지DataURL: 선택자료.이미지DataURL,
          image_data: 선택자료.이미지DataURL,
          출처라벨: `${선택자료.주체라벨} · ${선택자료.유형}`,
          발표자번호,
          발표자라벨,
          동시제출목록: []
        };
        상태.삼단계현재문항 = 교사현재문항;
        교사대표답OX = null;

        const imgEl = document.getElementById('교사_3단계문제이미지');
        const 대기El = document.getElementById('교사_3단계문제대기');
        if (imgEl && 교사현재문항.이미지DataURL) {
          imgEl.src = 교사현재문항.이미지DataURL;
          imgEl.classList.remove('hidden');
        }
        대기El?.classList.add('hidden');
        const 도형El = document.getElementById('교사_3단계문제도형');
        const 출처El = document.getElementById('교사_3단계문제출처');
        if (도형El) 도형El.textContent = `출제 도형: ${출제도형}`;
        if (출처El) 출처El.textContent = `출처: ${교사현재문항.출처라벨}`;

        document.getElementById('교사_3단계대표판정영역')?.classList.remove('hidden');
        document.getElementById('교사_대표정오체크영역')?.classList.add('hidden');
        document.getElementById('교사_실제정답선택창')?.classList.add('hidden');

        저장하기(true, 교사현재문항);
        교사3단계화면렌더();
      };
    });

    document.getElementById('교사_대표답_O')?.addEventListener('click', () => {
      교사대표답OX = 'O';
      document.getElementById('교사_대표정오체크영역')?.classList.remove('hidden');
      document.getElementById('교사_실제정답선택창')?.classList.add('hidden');
    });

    document.getElementById('교사_대표답_X')?.addEventListener('click', () => {
      교사대표답OX = 'X';
      document.getElementById('교사_대표정오체크영역')?.classList.remove('hidden');
      document.getElementById('교사_실제정답선택창')?.classList.add('hidden');
    });

    document.getElementById('교사_대표판정_맞음')?.addEventListener('click', async () => {
      const 정답OX = 교사대표답OX || 'O';
      await 교사정답기준채점실행(정답OX, true);
    });

    document.getElementById('교사_대표판정_틀림')?.addEventListener('click', () => {
      document.getElementById('교사_실제정답선택창')?.classList.remove('hidden');
    });

    document.getElementById('교사_실제정답_O')?.addEventListener('click', async () => {
      await 교사정답기준채점실행('O', false);
    });

    document.getElementById('교사_실제정답_X')?.addEventListener('click', async () => {
      await 교사정답기준채점실행('X', false);
    });

    document.getElementById('교사_버튼_3단계마치기')?.addEventListener('click', async () => {
      if (typeof 원격참가자목록불러오기 === 'function') {
        try {
          const 행목록 = await 원격참가자목록불러오기(현재방코드);
          if (Array.isArray(행목록)) 행목록.forEach(원격행참여자반영);
        } catch (_) {}
      }

      const 단위 = 단위정규화(상태.삼단계설정.활동단위 || 상태.활동단위);
      const 적립규칙 = 삼단계점수적립대상구하기(단위);
      const 표시단위 = 적립규칙.적립단위;
      const 최대 = 표시단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
      const 목록 = [];
      for (let i = 1; i <= 최대; i++) {
        const d = 상태.참여자데이터[`${표시단위}_${i}`] || 빈참여자객체(500);
        목록.push({
          라벨: 표시단위 === '모둠별' ? `${i}모둠` : `${i}번 학생`,
          코인: Number(d.코인 ?? 500)
        });
      }
      목록.sort((a, b) => b.코인 - a.코인);
      const 메달 = ['🥇', '🥈', '🥉'];
      const 순위목록El = document.getElementById('교사_3단계최종순위목록');
      if (순위목록El) {
        순위목록El.innerHTML = 목록.map((item, idx) => `
          <div class="bg-slate-800 border ${idx === 0 ? 'border-amber-400' : 'border-slate-700'} rounded-2xl p-4 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-xl">${메달[idx] || `${idx + 1}위`}</span>
              <span class="font-bold text-sm">${item.라벨}</span>
            </div>
            <span class="text-base font-bold text-amber-300">🪙 ${item.코인} 코인</span>
          </div>
        `).join('');
      }
      document.getElementById('교사_3단계최종순위영역')?.classList.remove('hidden');
    });

    if (typeof 수파베이스초기화 === 'function' && 수파베이스초기화()) {
      await 실시간구독재연결();
    }

    교사3단계화면렌더();
  };
})();