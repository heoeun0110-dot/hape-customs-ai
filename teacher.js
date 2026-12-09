(function () {
  'use strict';

  const 저장소키 = 'shape_customs_ai_v3_state';
  const 방코드저장소키 = 'shape_customs_ai_v3_room_code';

  function 여섯자리코드생성() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function 방코드가져오기또는생성() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = (params.get('방') || params.get('code') || '').trim();
      if (/^\d{6}$/.test(fromQuery)) {
        localStorage.setItem(방코드저장소키, fromQuery);
        return fromQuery;
      }
      const savedCode = (localStorage.getItem(방코드저장소키) || '').trim();
      if (/^\d{6}$/.test(savedCode)) {
        return savedCode;
      }
      const created = 여섯자리코드생성();
      localStorage.setItem(방코드저장소키, created);
      return created;
    } catch (_) {
      return 여섯자리코드생성();
    }
  }

  let 현재방코드 = 방코드가져오기또는생성();

  let 상태 = {
    방코드: 현재방코드,
    교사PIN: '1234',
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

  function 삼단계점수적립대상구하기(점수단위override = null) {
    const 초기단위 = 상태.활동단위 || '모둠별'; // '모둠별' | '학생 개인별'
    const 삼단계단위 = 점수단위override || 상태.삼단계설정.활동단위 || 초기단위;

    // 1. 모둠별 -> 모둠별: 3단계 점수도 모둠 코인에 누적
    // 2. 개인별 -> 개인별: 3단계 점수도 개인 코인에 누적
    // 3. 모둠별 -> 개인별: 학생 개인이 풀어도 배정/선택 모둠 코인에 합산
    // 4. 개인별 -> 모둠별: 3단계 점수도 모둠 코인에 누적
    if (초기단위 === '모둠별' && 삼단계단위 === '학생 개인별') {
      return { 적립단위: '모둠별', 모둠합산여부: true };
    }
    if (삼단계단위 === '모둠별') {
      return { 적립단위: '모둠별', 모둠합산여부: false };
    }
    return { 적립단위: '학생 개인별', 모둠합산여부: false };
  }

  async function 불러오기() {
    try {
      const saved = localStorage.getItem(저장소키);
      if (saved) {
        const parsed = JSON.parse(saved);
        상태 = {
          ...상태,
          ...parsed,
          학생모둠배정: { ...상태.학생모둠배정, ...(parsed.학생모둠배정 || {}) },
          단계해금: { ...상태.단계해금, ...(parsed.단계해금 || {}) },
          삼단계설정: { ...상태.삼단계설정, ...(parsed.삼단계설정 || {}) }
        };
      }
    } catch (_) {}

    if (/^\d{6}$/.test(String(상태.방코드 || ''))) {
      현재방코드 = String(상태.방코드);
    } else {
      상태.방코드 = 현재방코드;
    }

    if (typeof 수파베이스초기화 === 'function' && 수파베이스초기화()) {
      try {
        const 방 = typeof 원격방상태불러오기 === 'function' ? await 원격방상태불러오기(상태) : null;
        if (방) {
          상태.교사PIN = 방.teacher_pin || 상태.교사PIN;
          상태.활동단위 = 방.unit_type || 상태.활동단위;
          if (typeof 방.group_count === 'number' && 방.group_count >= 1) {
            상태.모둠수 = 방.group_count;
          }
          if (typeof 방.student_count === 'number' && 방.student_count >= 1) {
            상태.학생수 = 방.student_count;
          }
          상태.통과기준선 = 방.pass_threshold ?? 상태.통과기준선;
          상태.사전학습비중 = 방.preset_weight ?? 상태.사전학습비중;
          상태.단계해금.이단계 = !!방.step2_unlocked;
          상태.단계해금.삼단계 = !!방.step3_unlocked;
          if (방.step3_config && typeof 방.step3_config === 'object') {
            상태.삼단계설정 = { ...상태.삼단계설정, ...방.step3_config };
          }
          if (방.student_group_map && typeof 방.student_group_map === 'object') {
            상태.학생모둠배정 = { ...상태.학생모둠배정, ...방.student_group_map };
          }
          if (방.current_question !== undefined) {
            상태.삼단계현재문항 = 방.current_question;
          }
        }
      } catch (_) {}

      try {
        const 참여자 = typeof 원격참여자목록불러오기 === 'function' ? await 원격참여자목록불러오기() : [];
        if (Array.isArray(참여자)) {
          참여자.forEach((r) => {
            상태.참여자데이터[`${r.unit_type}_${r.participant_no}`] = {
              코인: r.coins,
              학습카운트: r.train_counts,
              학습점수반영: r.score_applied
            };
          });
        }
      } catch (_) {}

      try {
        const 갤러리 = typeof 원격갤러리불러오기 === 'function' ? await 원격갤러리불러오기() : [];
        if (Array.isArray(갤러리)) {
          상태.수집갤러리 = 갤러리.map((g) => ({
            id: g.id,
            주체라벨: g.participant_label,
            도형: g.shape_name,
            유형: g.data_type,
            이미지DataURL: g.image_data
          }));
        }
      } catch (_) {}
    }

    try {
      localStorage.setItem(저장소키, JSON.stringify(상태));
      localStorage.setItem(방코드저장소키, 현재방코드);
    } catch (_) {}
  }

  function 저장하기(원격동기화 = true) {
    상태.방코드 = 현재방코드;
    try {
      localStorage.setItem(저장소키, JSON.stringify(상태));
      localStorage.setItem(방코드저장소키, 현재방코드);
    } catch (_) {}
    if (원격동기화 && typeof 원격방상태저장하기 === 'function') {
      try {
        원격방상태저장하기(상태);
      } catch (_) {}
    }
  }

  async function 삼단계카훗문항출제하기(문항정보) {
    const 출제문항 = {
      id: `q_${Date.now()}`,
      도형: 문항정보.도형,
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
    저장하기(true);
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

    // 1차 시도: qrcode.js 라이브러리
    if (window.QRCode) {
      try {
        const level =
          (window.QRCode.CorrectLevel && (window.QRCode.CorrectLevel.L || window.QRCode.CorrectLevel.M)) ||
          undefined;

        const options = {
          text: qrText,
          width: 150,
          height: 150
        };
        if (level !== undefined) {
          options.correctLevel = level;
        }

        new QRCode(box, options);
        return;
      } catch (err) {
        console.warn('qrcodejs 렌더링 예외(폴백으로 전환):', err);
        box.innerHTML = '';
      }
    }

    // 2차 폴백: 외부 QR 이미지 생성 API 사용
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

    const 모둠별여부 = 상태.활동단위 === '모둠별';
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

  function 렌더교사화면() {
    document.getElementById('설정_활동단위').value = 상태.활동단위;
    document.getElementById('설정_모둠수').value = 상태.모둠수;
    document.getElementById('설정_학생수').value = 상태.학생수;
    document.getElementById('설정_통과기준선').value = 상태.통과기준선;
    document.getElementById('라벨_설정통과기준선').textContent = `${상태.통과기준선}%`;
    document.getElementById('설정_사전학습비중').value = 상태.사전학습비중;
    document.getElementById('라벨_설정사전비중').textContent = `${상태.사전학습비중}%`;
    document.getElementById('입력_기준배포URL').value = 상태.기준배포URL || '';

    const 방코드표시El = document.getElementById('표시_교사방코드');
    if (방코드표시El) {
      방코드표시El.textContent = 현재방코드;
    }

    const 삼단계학생수입력 = document.getElementById('설정_3단계학생수');
    if (삼단계학생수입력) {
      삼단계학생수입력.value = 상태.학생수;
    }

    const 최대 = 상태.활동단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
    const 순위 = [];
    for (let i = 1; i <= 최대; i++) {
      const d = 상태.참여자데이터[`${상태.활동단위}_${i}`] || {
        코인: 500,
        학습카운트: { 원기둥: { 물건: 0, 그림: 0, '3D': 0 }, 원뿔: { 물건: 0, 그림: 0, '3D': 0 }, 구: { 물건: 0, 그림: 0, '3D': 0 } }
      };
      const 합 = (s) => (d.학습카운트[s].물건 || 0) + (d.학습카운트[s].그림 || 0) + (d.학습카운트[s]['3D'] || 0);
      순위.push({
        라벨: 상태.활동단위 === '모둠별' ? `${i}모둠` : `${i}번 학생`,
        코인: d.코인,
        원기둥: 합('원기둥'),
        원뿔: 합('원뿔'),
        구: 합('구')
      });
    }
    순위.sort((a, b) => b.코인 - a.코인);

    document.getElementById('목록_참여자현황표').innerHTML = 순위.map((r, idx) => `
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

    document.getElementById('그리드_입력자료갤러리').innerHTML = 상태.수집갤러리.slice().reverse().map((g) => `
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <img src="${g.이미지DataURL}" alt="${g.도형}" class="w-full aspect-square object-cover bg-slate-900" />
        <div class="p-2 text-[11px]">
          <div class="font-bold truncate">${g.도형} (${g.유형})</div>
          <div class="text-slate-500 truncate">${g.주체라벨}</div>
        </div>
      </div>
    `).join('') || '<p class="col-span-full text-xs text-slate-400 py-6 text-center">수집된 이미지가 없습니다.</p>';

    const base = 기준URL();
    const 단위코드 = 상태.활동단위 === '모둠별' ? '모둠' : '개인';
    const 시작링크 = base
      ? `${base}?방=${encodeURIComponent(현재방코드)}&단계=1&단위=${encodeURIComponent(단위코드)}&수=${최대}&기준=${상태.통과기준선}`
      : '';
    document.getElementById('입력_시작학생링크').value = 시작링크;
    QR그리기('박스_시작QR코드', 시작링크);

    const 삼단위코드 = 상태.삼단계설정.활동단위 === '모둠별' ? '모둠' : '개인';
    const 삼최대 = 상태.삼단계설정.활동단위 === '모둠별' ? 상태.모둠수 : 상태.학생수;
    const 삼링크 = base
      ? `${base}?방=${encodeURIComponent(현재방코드)}&단계=3&단위=${encodeURIComponent(삼단위코드)}&수=${삼최대}`
      : '';
    document.getElementById('입력_3단계학생링크').value = 삼링크;
    QR그리기('박스_3단계QR코드', 삼링크);

    렌더학생모둠배정();
  }

  window.onload = async function () {
    await 불러오기();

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
        document.querySelectorAll('.탭_교사내부').forEach((b) => {
          b.className = `탭_교사내부 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm ${b === btn ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`;
        });
        ['설정', '자료확인', '3단계전환'].forEach((t) => {
          const panel = document.getElementById(`교사패널_${t}`);
          if (!panel) return;
          const isTarget = t === tab;
          panel.classList.toggle('hidden', !isTarget);
          if (t === '설정' || t === '3단계전환') {
            panel.classList.toggle('grid', isTarget);
          }
        });
        렌더교사화면();
      };
    });

    const 새방코드버튼 = document.getElementById('버튼_새방코드발급');
    if (새방코드버튼) {
      새방코드버튼.onclick = () => {
        현재방코드 = 여섯자리코드생성();
        상태.방코드 = 현재방코드;
        저장하기(true);
        렌더교사화면();
      };
    }

    document.getElementById('설정_활동단위').onchange = (e) => {
      상태.활동단위 = e.target.value;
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
      if (삼단계학생수입력) {
        삼단계학생수입력.value = s;
      }
      저장하기(true);
      렌더교사화면();
    };
    document.getElementById('체크_모둠별학생배정').onchange = (e) => {
      상태.모둠별학생배정사용 = !!e.target.checked;
      if (상태.모둠별학생배정사용) {
        학생모둠배정초기화채우기(false);
      }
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
      저장하기(true);
      location.href = `./index.html?방=${encodeURIComponent(현재방코드)}`;
    };
    document.getElementById('설정_3단계활동단위').onchange = (e) => {
      상태.삼단계설정.활동단위 = e.target.value;
      document.getElementById('박스_3단계개인학생수').classList.toggle('hidden', e.target.value !== '학생 개인별');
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
    };
    document.getElementById('버튼_3단계시작확정').onclick = () => {
      상태.단계해금.이단계 = true;
      상태.단계해금.삼단계 = true;
      상태.삼단계설정.현재순서번호 = 1;
      상태.삼단계설정.현재순서진행문항 = 0;
      저장하기(true);
      location.href = `./index.html?방=${encodeURIComponent(현재방코드)}&단계=3`;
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
  };
})();