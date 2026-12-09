(function () {
  'use strict';

  const 도형목록 = ['원기둥', '원뿔', '구'];
  const 입력유형목록 = ['물건', '그림', '3D'];
  const 저장소키 = 'shape_customs_ai_v3_state';
  const 방코드저장소키 = 'shape_customs_ai_v3_room_code';
  const 필수유형별장수 = 5;

  const 교과서정의기준 = {
    원기둥: [
      { id: 'cyl_base_circle', text: '위와 아래에 있는 두 면이 서로 평행하고 합동인 원이 아니다' },
      { id: 'cyl_side_curved', text: '옆면이 굽은 면이 아니거나 직사각형으로 펼쳐지지 않는 구조다' },
      { id: 'cyl_height_perpendicular', text: '두 밑면에 수직인 선분의 길이(높이)가 일정하지 않다' }
    ],
    원뿔: [
      { id: 'cone_base_circle', text: '밑면이 평면인 원이 아니다' },
      { id: 'cone_vertex_point', text: '옆면을 둘러싼 굽은 면의 꼭짓점(원뿔의 꼭짓점)이 하나로 모이지 않는다' },
      { id: 'cone_height_axis', text: '원뿔의 꼭짓점에서 밑면에 수직으로 내린 선분(높이) 기준이 맞지 않는다' }
    ],
    구: [
      { id: 'sphere_center_equidistant', text: '구 위의 한 점에서 중심까지의 거리가 모두 같지 않다' },
      { id: 'sphere_any_slice_circle', text: '어느 방향으로 잘라도 단면이 항상 원이 되지 않는다' },
      { id: 'sphere_flat_or_corner', text: '평평한 면이나 모서리·꼭짓점이 존재하는 도형이다' }
    ]
  };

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

  function 빈학습카운트생성() {
    return {
      원기둥: { 물건: 0, 그림: 0, '3D': 0 },
      원뿔: { 물건: 0, 그림: 0, '3D': 0 },
      구: { 물건: 0, 그림: 0, '3D': 0 }
    };
  }

  let 앱상태 = {
    방코드: 현재방코드,
    교사PIN: '1234',
    현재단계: 1,
    활동단위: '모둠별',
    현재참여자번호: 1,
    모둠수: 6,
    학생수: 24,
    통과기준선: 85,
    사전학습비중: 40,
    학생모둠배정: {},
    모둠별학생배정사용: false,
    단계해금: { 이단계: false, 삼단계: false },
    삼단계설정: {
      활동단위: '모둠별',
      문항수: 2,
      현재순서번호: 1,
      현재순서진행문항: 0
    },
    참여자데이터: {},
    수집갤러리: []
  };

  let 모달콜백확인 = null;
  let 모달콜백취소 = null;
  let 모달PIN모드 = false;

  let 모바일넷모델 = null;
  let knn분류기 = null;
  let AI준비완료 = false;
  let 실시간판별타이머 = null;

  let 웹캠스트림 = null;
  let 입력소스모드 = '웹캠';
  let 현재자료유형 = '물건';
  let 그림판그리는중 = false;
  let 그림판마지막좌표 = null;

  let threeRenderer = null;
  let threeScene = null;
  let threeCamera = null;
  let threeMesh = null;
  let threeAnimId = null;
  let 현재3D도형 = '원기둥';
  let 현재3D배율 = 0.65;
  let three드래그중 = false;
  let three이전포인터 = { x: 0, y: 0 };
  let three회전각 = { x: 0.35, y: 0.45 };

  let 일단계테스트활성 = false;
  let 일단계테스트통계 = { 맞음: 0, 틀림: 0 };
  let 일단계현재예측도형 = null;
  let 일단계현재예측확률 = 0;

  let 이단계검수활성 = false;
  let 이단계검수통계 = { 맞음: 0, 틀림: 0 };
  let 이단계현재예측도형 = null;

  let 삼단계현재문항 = null;
  let 삼단계단상선택OX = null;

  /* ── 공통 정규화·연동 헬퍼 ── */
  function 단위정규화(값) {
    if (값 === '학생 개인별' || 값 === '개인' || 값 === 'personal' || 값 === 'student') {
      return '학생 개인별';
    }
    return '모둠별';
  }

  function 도형이름정규화(값) {
    const s = String(값 || '').trim();
    if (s.includes('원기둥') || s.toLowerCase() === 'cylinder') return '원기둥';
    if (s.includes('원뿔') || s.toLowerCase() === 'cone') return '원뿔';
    if (s.includes('구') || s.toLowerCase() === 'sphere') return '구';
    return '원기둥';
  }

  function 유형이름정규화(값) {
    const s = String(값 || '').trim();
    if (s.includes('3D') || s.includes('3d') || s.toLowerCase() === '3d') return '3D';
    if (s.includes('그림') || s.toLowerCase() === 'draw') return '그림';
    return '물건';
  }

  function 이미지데이터정규화(항목) {
    if (!항목 || typeof 항목 !== 'object') return '';
    return (
      항목.이미지DataURL ||
      항목.image_data ||
      항목.imageData ||
      항목.dataUrl ||
      항목.image ||
      ''
    );
  }

  function 갤러리항목정규화(항목) {
    if (!항목 || typeof 항목 !== 'object') return null;
    const img = 이미지데이터정규화(항목);
    if (!img) return null;
    const 도형 = 도형이름정규화(항목.도형 || 항목.shape_type || 항목.shape_name || 항목.shape);
    const 유형 = 유형이름정규화(항목.유형 || 항목.source_type || 항목.data_type || 항목.type);
    const 라벨 =
      항목.주체라벨 ||
      항목.author_name ||
      항목.participant_label ||
      항목.label ||
      '참가자';
    return {
      id: 항목.id || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      주체라벨: 라벨,
      도형,
      유형,
      이미지DataURL: img,
      image_data: img,
      shape_type: 도형,
      source_type: 유형,
      author_name: 라벨
    };
  }

  async function 원격참여자안전저장(단위, 번호, 주체객체) {
    const 정규단위 = 단위정규화(단위);
    const 정제번호 = Math.max(1, parseInt(번호, 10) || 1);
    const 데이터 = 주체데이터보장(정규단위, 정제번호);
    if (주체객체 && typeof 주체객체.코인 === 'number') {
      데이터.코인 = 주체객체.코인;
    }
    로컬저장하기();

    if (typeof 원격참여자저장하기 === 'function') {
      try {
        await 원격참여자저장하기(정규단위, 정제번호, 데이터);
      } catch (_) {}
      try {
        await 원격참여자저장하기(현재방코드, 정규단위, 정제번호, 데이터);
      } catch (_) {}
      try {
        await 원격참여자저장하기({
          roomCode: 현재방코드,
          unitType: 정규단위,
          unitKey: 정제번호,
          score: 데이터.코인,
          learnCounts: 데이터.학습카운트,
          data: 데이터
        });
      } catch (_) {}
    }
  }

  async function 원격방안전저장(문항객체) {
    앱상태.방코드 = 현재방코드;
    로컬저장하기();
    if (typeof 원격방상태저장하기 === 'function') {
      try {
        await 원격방상태저장하기(앱상태, 문항객체);
      } catch (_) {}
      try {
        await 원격방상태저장하기(현재방코드, 앱상태, 문항객체);
      } catch (_) {}
    }
  }

  async function 원격갤러리안전저장(새항목) {
    const 정규항목 = 갤러리항목정규화(새항목);
    if (!정규항목 || !정규항목.이미지DataURL) return;

    const 방코드값 = String(
      (typeof 앱상태 !== 'undefined' && 앱상태 && 앱상태.방코드) ||
      (typeof 현재방코드 !== 'undefined' && 현재방코드) ||
      (typeof 방코드가져오기 === 'function' ? 방코드가져오기('') : '') ||
      ''
    ).trim();

    if (!방코드값) return;

    const 라벨값 = String(정규항목.주체라벨 || '참가자').trim();
    const 페이로드 = {
      room_code: 방코드값,
      방코드: 방코드값,
      participant_key: 라벨값,
      participant_label: 라벨값,
      주체라벨: 라벨값,
      shape_name: 정규항목.도형,
      도형: 정규항목.도형,
      data_type: 정규항목.유형,
      유형: 정규항목.유형,
      image_data: 정규항목.이미지DataURL,
      이미지DataURL: 정규항목.이미지DataURL
    };

    if (typeof 원격갤러리항목저장하기 === 'function') {
      try {
        const 결과 = await 원격갤러리항목저장하기(방코드값, 페이로드);
        if (!결과) {
          console.warn('원격갤러리항목저장하기 실패:', 방코드값, 페이로드.shape_name);
        }
      } catch (err) {
        console.warn('원격갤러리안전저장 오류:', err);
      }
    }
  }

  function 도형별학습량점수영역숨기기() {
    const 후보ID목록 = [
      '영역_도형별학습량점수',
      '카드_도형별학습량점수',
      '패널_도형별학습량점수',
      '섹션_도형별학습량점수',
      '박스_도형별학습량점수'
    ];
    후보ID목록.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });

    document.querySelectorAll('div, section').forEach((el) => {
      if (el.dataset.hiddenShapeSummary === '1') return;
      const 텍스트 = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const hasHeader = 텍스트.includes('도형별 학습량 & 점수');
      const hasShapeCounts =
        텍스트.includes('원기둥') &&
        텍스트.includes('원뿔') &&
        텍스트.includes('구') &&
        텍스트.includes('장') &&
        텍스트.includes('점');
      const isTooLarge = 텍스트.includes('필수 15장') || 텍스트.includes('AI테스트하기') || 텍스트.includes('카메라');

      if (hasHeader && hasShapeCounts && !isTooLarge && el.children.length <= 4) {
        el.classList.add('hidden');
        el.dataset.hiddenShapeSummary = '1';
      }
    });
  }

  function 방코드표시갱신() {
    const 방코드El = document.getElementById('표시_방코드');
    if (방코드El) 방코드El.textContent = 현재방코드;
  }

  function 모달열기({ 아이콘 = '🤖', 제목 = '안내', 내용 = '', 확인텍스트 = '예', 취소텍스트 = '아니오', 취소표시 = true, pin모드 = false, onConfirm = null, onCancel = null }) {
    document.getElementById('모달_아이콘').textContent = 아이콘;
    document.getElementById('모달_제목').textContent = 제목;
    document.getElementById('모달_내용').textContent = 내용;
    const 확인버튼 = document.getElementById('모달_확인버튼');
    const 취소버튼 = document.getElementById('모달_취소버튼');
    확인버튼.textContent = 확인텍스트;
    취소버튼.textContent = 취소텍스트;
    취소버튼.classList.toggle('hidden', !취소표시);

    모달PIN모드 = pin모드;
    const pin영역 = document.getElementById('모달_PIN영역');
    const pin입력 = document.getElementById('모달_PIN입력');
    const pin오류 = document.getElementById('모달_PIN오류');
    pin영역.classList.toggle('hidden', !pin모드);
    pin오류.classList.add('hidden');
    if (pin모드) {
      pin입력.value = '';
      setTimeout(() => pin입력.focus(), 50);
    }

    모달콜백확인 = onConfirm;
    모달콜백취소 = onCancel;
    document.getElementById('모달_배경').classList.remove('hidden');
  }

  function 모달닫기() {
    document.getElementById('모달_배경').classList.add('hidden');
    모달콜백확인 = null;
    모달콜백취소 = null;
    모달PIN모드 = false;
  }

  function 주체키생성(단위, 번호) {
    const 정규단위 = 단위정규화(단위);
    const 정제번호 = Math.max(1, parseInt(번호, 10) || 1);
    return `${정규단위}_${정제번호}`;
  }

  function 현재주체라벨가져오기(단위 = 앱상태.활동단위, 번호 = 앱상태.현재참여자번호) {
    const 정규단위 = 단위정규화(단위);
    const 정제번호 = Math.max(1, parseInt(번호, 10) || 1);
    return 정규단위 === '모둠별' ? `${정제번호}모둠` : `${정제번호}번 학생`;
  }

  function 주체데이터보장(단위, 번호) {
    const 키 = 주체키생성(단위, 번호);
    if (!앱상태.참여자데이터[키]) {
      앱상태.참여자데이터[키] = {
        코인: 500,
        학습카운트: 빈학습카운트생성(),
        학습점수반영: { 원기둥: 0, 원뿔: 0, 구: 0 }
      };
    } else {
      if (typeof 앱상태.참여자데이터[키].코인 !== 'number' || isNaN(앱상태.참여자데이터[키].코인)) {
        앱상태.참여자데이터[키].코인 = 500;
      }
      if (!앱상태.참여자데이터[키].학습카운트) {
        앱상태.참여자데이터[키].학습카운트 = 빈학습카운트생성();
      }
      도형목록.forEach((도형) => {
        if (typeof 앱상태.참여자데이터[키].학습카운트[도형] !== 'object' || !앱상태.참여자데이터[키].학습카운트[도형]) {
          const 기존합 = Number(앱상태.참여자데이터[키].학습카운트[도형]) || 0;
          앱상태.참여자데이터[키].학습카운트[도형] = { 물건: 기존합, 그림: 0, '3D': 0 };
        } else {
          입력유형목록.forEach((유형) => {
            if (typeof 앱상태.참여자데이터[키].학습카운트[도형][유형] !== 'number') {
              앱상태.참여자데이터[키].학습카운트[도형][유형] = 0;
            }
          });
        }
      });
      if (!앱상태.참여자데이터[키].학습점수반영) {
        앱상태.참여자데이터[키].학습점수반영 = { 원기둥: 0, 원뿔: 0, 구: 0 };
      }
    }
    return 앱상태.참여자데이터[키];
  }

  function 현재주체데이터() {
    return 주체데이터보장(앱상태.활동단위, 앱상태.현재참여자번호);
  }

  function 도형유형별장수가져오기(주체, 도형, 유형) {
    return (주체.학습카운트 && 주체.학습카운트[도형] && 주체.학습카운트[도형][유형]) || 0;
  }

  function 도형총학습장수가져오기(주체, 도형) {
    return 입력유형목록.reduce((합, 유형) => 합 + 도형유형별장수가져오기(주체, 도형, 유형), 0);
  }

  function 도형필수학습완료여부(주체, 도형) {
    return 입력유형목록.every((유형) => 도형유형별장수가져오기(주체, 도형, 유형) >= 필수유형별장수);
  }

  function 학습장수구간점수계산(장수) {
    if (장수 >= 50) return 30;
    if (장수 >= 30) return 20;
    if (장수 >= 15) return 10;
    return 0;
  }

  function 도형학습점수동기화(주체, 도형) {
    const 총장수 = 도형총학습장수가져오기(주체, 도형);
    const 목표점수 = 학습장수구간점수계산(총장수);
    const 기존반영 = 주체.학습점수반영[도형] || 0;
    if (목표점수 !== 기존반영) {
      주체.코인 += (목표점수 - 기존반영);
      주체.학습점수반영[도형] = 목표점수;
    }
    return 목표점수;
  }

  function 학생배정모둠가져오기(학생번호) {
    const 총모둠수 = Math.max(1, parseInt(앱상태.모둠수, 10) || 6);
    const 총학생수 = Math.max(1, parseInt(앱상태.학생수, 10) || 24);
    const 번호 = Math.max(1, parseInt(학생번호, 10) || 1);

    if (앱상태.모둠별학생배정사용 && 앱상태.학생모둠배정 && typeof 앱상태.학생모둠배정 === 'object') {
      const 지정값 = parseInt(앱상태.학생모둠배정[String(번호)], 10);
      if (!isNaN(지정값) && 지정값 >= 1 && 지정값 <= 총모둠수) {
        return 지정값;
      }
    }
    return Math.min(총모둠수, Math.floor(((번호 - 1) * 총모둠수) / 총학생수) + 1) || 1;
  }

  function 동시참여모둠셀렉트갱신(학생번호, 학생번호변경됨 = false) {
    const 모둠셀렉트 = document.getElementById('선택_동시참여모둠');
    if (!모둠셀렉트) return;

    const 개인모드여부 = 단위정규화(앱상태.삼단계설정.활동단위) === '학생 개인별';
    모둠셀렉트.classList.toggle('hidden', !개인모드여부);
    if (!개인모드여부) return;

    const 총모둠수 = Math.max(1, parseInt(앱상태.모둠수, 10) || 6);
    const 번호 = parseInt(학생번호 || document.getElementById('선택_동시참여자')?.value, 10) || 1;
    const 배정모둠 = 학생배정모둠가져오기(번호);

    const 기존선택모둠 = parseInt(모둠셀렉트.value, 10);
    const 사용자가직접선택함 = !학생번호변경됨 && 모둠셀렉트.dataset.userPicked === '1';
    const 목표모둠 = (사용자가직접선택함 && 기존선택모둠 >= 1 && 기존선택모둠 <= 총모둠수)
      ? 기존선택모둠
      : 배정모둠;

    모둠셀렉트.innerHTML = '';
    for (let g = 1; g <= 총모둠수; g++) {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = `${g}모둠`;
      if (g === 목표모둠) opt.selected = true;
      모둠셀렉트.appendChild(opt);
    }

    모둠셀렉트.onchange = () => {
      모둠셀렉트.dataset.userPicked = '1';
    };
  }

  function 삼단계점수모둠합산여부() {
    return 단위정규화(앱상태.활동단위) === '모둠별' && 단위정규화(앱상태.삼단계설정.활동단위) === '학생 개인별';
  }

  function 코인적립대상가져오기(단계구분, 제출단위, 번호, 제출객체 = null) {
    const 정제번호 = Math.max(1, parseInt(번호, 10) || 1);
    if (단계구분 === 2) {
      return {
        단위: 단위정규화(앱상태.활동단위),
        번호: 정제번호
      };
    }

    const 정규제출단위 = 단위정규화(제출단위);
    if (정규제출단위 === '모둠별') {
      return {
        단위: '모둠별',
        번호: 정제번호
      };
    }

    if (삼단계점수모둠합산여부()) {
      const 모둠번호 = (제출객체 && parseInt(제출객체.모둠번호, 10)) || 학생배정모둠가져오기(정제번호);
      return {
        단위: '모둠별',
        번호: 모둠번호
      };
    }

    return {
      단위: '학생 개인별',
      번호: 정제번호
    };
  }

  function 로컬저장하기() {
    앱상태.방코드 = 현재방코드;
    try {
      const 경량갤러리 = (앱상태.수집갤러리 || [])
        .map(갤러리항목정규화)
        .filter(Boolean)
        .slice(-30);
      localStorage.setItem(저장소키, JSON.stringify({
        ...앱상태,
        수집갤러리: 경량갤러리
      }));
      localStorage.setItem(방코드저장소키, 현재방코드);
    } catch (_) {}
  }

  function 로컬불러오기() {
    try {
      const raw = localStorage.getItem(저장소키);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const params = new URLSearchParams(window.location.search);
      const queryRoom = (params.get('방') || params.get('room') || params.get('code') || '').trim();
      const savedRoom = (localStorage.getItem(방코드저장소키) || '').trim();
      const targetRoom = /^\d{6}$/.test(queryRoom)
        ? queryRoom
        : (/^\d{6}$/.test(savedRoom) ? savedRoom : String(parsed.방코드 || 현재방코드));
      const sameRoom = String(parsed.방코드 || '') === targetRoom;
      앱상태 = {
        ...앱상태,
        ...parsed,
        활동단위: 단위정규화(parsed.활동단위 || 앱상태.활동단위),
        학생모둠배정: { ...앱상태.학생모둠배정, ...(parsed.학생모둠배정 || {}) },
        단계해금: { ...앱상태.단계해금, ...(parsed.단계해금 || {}) },
        삼단계설정: {
          ...앱상태.삼단계설정,
          ...(parsed.삼단계설정 || {}),
          활동단위: 단위정규화((parsed.삼단계설정 && parsed.삼단계설정.활동단위) || 앱상태.삼단계설정.활동단위)
        },
        참여자데이터: parsed.참여자데이터 || {},
        수집갤러리: Array.isArray(parsed.수집갤러리)
          ? parsed.수집갤러리.map(갤러리항목정규화).filter(Boolean)
          : []
      };
      if (/^\d{6}$/.test(String(앱상태.방코드 || ''))) {
        현재방코드 = String(앱상태.방코드);
      } else {
        앱상태.방코드 = 현재방코드;
      }
    } catch (_) {}
  }

  let 일단계QR접속고정 = false;

  function URL파라미터적용() {
    const params = new URLSearchParams(window.location.search);
    const roomParam = (params.get('방') || params.get('code') || '').trim();
    if (/^\d{6}$/.test(roomParam)) {
      현재방코드 = roomParam;
      앱상태.방코드 = roomParam;
      try { localStorage.setItem(방코드저장소키, roomParam); } catch (_) {}
    }

    const stepParam = parseInt(params.get('단계'), 10);
    const unitParam = params.get('단위');
    const countParam = parseInt(params.get('수'), 10);
    const passParam = parseInt(params.get('기준'), 10);

    if (unitParam) {
      앱상태.활동단위 = 단위정규화(unitParam);
    }

    if (!isNaN(countParam) && countParam >= 1 && countParam <= 40) {
      if (앱상태.활동단위 === '모둠별') 앱상태.모둠수 = Math.min(12, countParam);
      else 앱상태.학생수 = countParam;
    }

    if (!isNaN(passParam) && passParam >= 80 && passParam <= 90) {
      앱상태.통과기준선 = passParam;
    }

    if (stepParam === 3) {
      일단계QR접속고정 = false;
      앱상태.단계해금.이단계 = true;
      앱상태.단계해금.삼단계 = true;
      앱상태.현재단계 = 3;
    } else if (stepParam === 2) {
      일단계QR접속고정 = false;
      앱상태.단계해금.이단계 = true;
      앱상태.현재단계 = 2;
    } else if (stepParam === 1) {
      일단계QR접속고정 = true;
      앱상태.현재단계 = 1;
    }
  }

  function 원격행참여자키변환(행) {
    if (!행) return null;
    const rawUnit = 행.unit_type ?? 행.단위 ?? 행.unit ?? 'group';
    const 단위 = 단위정규화(rawUnit);
    const 번호 = Math.max(1, parseInt(행.unit_key ?? 행.participant_no ?? 행.번호 ?? 행.unitKey ?? 1, 10) || 1);
    const rawCounts = 행.learn_counts || 행.train_counts || 행.학습카운트 || {};
    const 정규카운트 = 빈학습카운트생성();
    도형목록.forEach((도형) => {
      const src = rawCounts[도형];
      if (src && typeof src === 'object') {
        입력유형목록.forEach((유형) => {
          정규카운트[도형][유형] = Number(src[유형]) || 0;
        });
      }
    });
    const 원격코인 = 행.score ?? 행.coins ?? 행.코인;
    const 기존데이터 = 앱상태.참여자데이터[주체키생성(단위, 번호)];
    const 최종코인 = (원격코인 !== undefined && 원격코인 !== null && !isNaN(Number(원격코인)))
      ? Number(원격코인)
      : (기존데이터 && typeof 기존데이터.코인 === 'number' ? 기존데이터.코인 : 500);

    return {
      키: 주체키생성(단위, 번호),
      데이터: {
        코인: 최종코인,
        학습카운트: 정규카운트,
        학습점수반영: {
          원기둥: 학습장수구간점수계산(도형총학습장수가져오기({ 학습카운트: 정규카운트 }, '원기둥')),
          원뿔: 학습장수구간점수계산(도형총학습장수가져오기({ 학습카운트: 정규카운트 }, '원뿔')),
          구: 학습장수구간점수계산(도형총학습장수가져오기({ 학습카운트: 정규카운트 }, '구'))
        }
      }
    };
  }

  function 원격갤러리항목변환(항목) {
    return 갤러리항목정규화(항목);
  }

  function 원격방메타적용(원격방) {
    if (!원격방) return;
    if (원격방.unit_mode) {
      앱상태.활동단위 = 단위정규화(원격방.unit_mode);
    }

    if (typeof 원격방.group_count === 'number' && 원격방.group_count >= 1) {
      앱상태.모둠수 = 원격방.group_count;
    }
    if (typeof 원격방.pass_score === 'number' && 원격방.pass_score >= 1) {
      앱상태.통과기준선 = 원격방.pass_score;
    }
    if (Number(원격방.stage) >= 2) {
      앱상태.단계해금.이단계 = true;
    }
    if (Number(원격방.stage) >= 3) {
      앱상태.단계해금.이단계 = true;
      앱상태.단계해금.삼단계 = true;
    }

    const q = 원격방.current_question;
    if (q && typeof q === 'object') {
      if (q._roomMeta) {
        const m = q._roomMeta;
        if (typeof m.학생수 === 'number' && m.학생수 >= 1) 앱상태.학생수 = m.학생수;
        if (typeof m.모둠별학생배정사용 === 'boolean') 앱상태.모둠별학생배정사용 = m.모둠별학생배정사용;
        if (m.학생모둠배정 && typeof m.학생모둠배정 === 'object') {
          앱상태.학생모둠배정 = { ...앱상태.학생모둠배정, ...m.학생모둠배정 };
        }
        if (m.삼단계설정 && typeof m.삼단계설정 === 'object') {
          앱상태.삼단계설정 = {
            ...앱상태.삼단계설정,
            ...m.삼단계설정,
            활동단위: 단위정규화(m.삼단계설정.활동단위 || 앱상태.삼단계설정.활동단위)
          };
        }
      }
      const 출제도형값 = q.출제도형 || q.shape_type || q.shape || q.도형;
      const 문항이미지 = 이미지데이터정규화(q);
      if (출제도형값 || 문항이미지) {
        삼단계현재문항 = {
          출제도형: 도형이름정규화(출제도형값),
          이미지DataURL: 문항이미지,
          출처라벨: q.출처라벨 || q.source_label || '수집 사진',
          발표자번호: Math.max(1, parseInt(q.발표자번호 ?? q.turn_no ?? 1, 10) || 1),
          발표자라벨: q.발표자라벨 || q.presenter_label || '',
          동시제출목록: Array.isArray(q.동시제출목록) ? q.동시제출목록 : (Array.isArray(q.submissions) ? q.submissions : [])
        };
      } else {
        삼단계현재문항 = null;
      }
    }
  }

  async function 원격데이터동기화() {
    if (typeof 원격방상태보장하기 === 'function') {
      try { await 원격방상태보장하기(현재방코드, 앱상태); } catch (_) {}
    }

    let 원격방 = null;
    if (typeof 원격방상태불러오기 === 'function') {
      try { 원격방 = await 원격방상태불러오기(현재방코드); } catch (_) {}
    }
    원격방메타적용(원격방);

    let 원격참여자목록 = [];
    if (typeof 원격참가자목록불러오기 === 'function') {
      try { 원격참여자목록 = await 원격참가자목록불러오기(현재방코드); } catch (_) {}
    }
    if (Array.isArray(원격참여자목록)) {
      원격참여자목록.forEach((행) => {
        const 변환 = 원격행참여자키변환(행);
        if (변환) {
          앱상태.참여자데이터[변환.키] = 변환.데이터;
        }
      });
    }

    let 원격갤러리 = [];
    if (typeof 원격갤러리불러오기 === 'function') {
      try { 원격갤러리 = await 원격갤러리불러오기(현재방코드); } catch (_) {}
    }
    if (Array.isArray(원격갤러리)) {
      const 변환목록 = 원격갤러리.map(원격갤러리항목변환).filter(Boolean).reverse();
      if (변환목록.length > 0) {
        const 합집합맵 = new Map();
        앱상태.수집갤러리.forEach((g) => {
          const 정 = 갤러리항목정규화(g);
          if (정) 합집합맵.set(정.id, 정);
        });
        변환목록.forEach((g) => 합집합맵.set(g.id, g));
        앱상태.수집갤러리 = Array.from(합집합맵.values()).slice(-60);
      }
    }

    로컬저장하기();
    전체UI갱신();
  }

  async function AI엔진초기화() {
    const 배지 = document.getElementById('배지_AI엔진상태');
    try {
      if (typeof tf !== 'undefined' && tf.ready) {
        await tf.ready();
      }
      if (!knn분류기 && typeof knnClassifier !== 'undefined') {
        knn분류기 = knnClassifier.create();
      }
      if (!모바일넷모델 && typeof mobilenet !== 'undefined') {
        모바일넷모델 = await mobilenet.load({ version: 2, alpha: 1.0 });
      }
      AI준비완료 = !!(모바일넷모델 && knn분류기);
      if (AI준비완료 && 배지) {
        배지.className = 'shrink-0 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1.5';
        배지.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-600"></span><span>AI 시각 신경망 준비 완료</span>';
      } else if (!AI준비완료) {
        throw new Error('모델 객체 미생성');
      }
    } catch (err) {
      AI준비완료 = false;
      if (배지) {
        배지.className = 'shrink-0 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1.5';
        배지.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span><span>AI 오프라인/시뮬레이션 모드</span>';
      }
    }
  }

  function 입력소스전환(모드) {
    입력소스모드 = 모드;
    const 맵 = {
      웹캠: '소스_웹캠',
      '3D뷰어': '소스_3D뷰어',
      그림판: '소스_그림판',
      파일: '소스_파일'
    };
    Object.entries(맵).forEach(([k, id]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.className = k === 모드
        ? 'px-2 py-1 rounded bg-indigo-600 text-white font-semibold'
        : 'px-2 py-1 rounded text-slate-300 hover:text-white font-medium';
    });

    const videoEl = document.getElementById('비디오_웹캠');
    const threeEl = document.getElementById('캔버스_3D뷰어');
    const canvasEl = document.getElementById('캔버스_입력');
    const 대기오버레이 = document.getElementById('오버레이_카메라대기');
    const 보조패널 = document.getElementById('패널_보조입력컨트롤');
    const ctrl3D = document.getElementById('컨트롤_3D뷰어');
    const ctrlDraw = document.getElementById('컨트롤_그림판');
    const ctrlFile = document.getElementById('컨트롤_파일업로드');
    const 배지모드 = document.getElementById('배지_입력모드');

    videoEl?.classList.add('hidden');
    threeEl?.classList.add('hidden');
    canvasEl?.classList.add('hidden');
    ctrl3D?.classList.add('hidden');
    ctrlDraw?.classList.add('hidden');
    ctrlFile?.classList.add('hidden');

    if (모드 === '웹캠') {
      보조패널?.classList.add('hidden');
      if (웹캠스트림) {
        videoEl?.classList.remove('hidden');
        대기오버레이?.classList.add('hidden');
        if (배지모드) 배지모드.textContent = '물건 · 카메라';
      } else {
        대기오버레이?.classList.remove('hidden');
        if (배지모드) 배지모드.textContent = '물건 · 대기';
      }
      자료유형자동선택('물건');
    } else if (모드 === '3D뷰어') {
      웹캠끄기();
      대기오버레이?.classList.add('hidden');
      보조패널?.classList.remove('hidden');
      ctrl3D?.classList.remove('hidden');
      if (threeEl) {
        threeEl.classList.remove('hidden');
        threeEl.style.touchAction = 'none';
        threeEl.style.cursor = 'grab';
      }
      document.getElementById('오버레이_실시간판독')?.style.setProperty('pointer-events', 'none');
      if (배지모드) 배지모드.textContent = '3D · 자유회전';
      자료유형자동선택('3D');
      three뷰어초기화및시작();
    } else if (모드 === '그림판') {
      웹캠끄기();
      대기오버레이?.classList.add('hidden');
      보조패널?.classList.remove('hidden');
      ctrlDraw?.classList.remove('hidden');
      canvasEl?.classList.remove('hidden');
      if (배지모드) 배지모드.textContent = '그림 · 그림판';
      자료유형자동선택('그림');
      그림판초기화(false);
    } else if (모드 === '파일') {
      웹캠끄기();
      대기오버레이?.classList.add('hidden');
      보조패널?.classList.remove('hidden');
      ctrlFile?.classList.remove('hidden');
      canvasEl?.classList.remove('hidden');
      if (배지모드) 배지모드.textContent = '물건 · 사진';
      자료유형자동선택('물건');
    }
  }

  function 자료유형자동선택(유형) {
    현재자료유형 = 유형이름정규화(유형);
    document.querySelectorAll('.버튼_자료유형선택').forEach((btn) => {
      const active = btn.dataset.type === 현재자료유형;
      btn.className = active
        ? '버튼_자료유형선택 py-1.5 px-2 rounded-lg font-bold bg-indigo-600 text-white'
        : '버튼_자료유형선택 py-1.5 px-2 rounded-lg font-bold bg-white text-slate-700 border border-slate-200';
    });
  }

  async function 웹캠켜기() {
    입력소스전환('웹캠');
    if (웹캠스트림) return;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('브라우저가 카메라 API를 지원하지 않습니다.');
      }
      웹캠스트림 = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      const videoEl = document.getElementById('비디오_웹캠');
      if (videoEl) {
        videoEl.srcObject = 웹캠스트림;
        await videoEl.play();
        videoEl.classList.remove('hidden');
      }
      document.getElementById('오버레이_카메라대기')?.classList.add('hidden');
      const 배지모드 = document.getElementById('배지_입력모드');
      if (배지모드) 배지모드.textContent = '물건 · 카메라';
      실시간판별루프시작();
    } catch (err) {
      모달열기({
        아이콘: '📷',
        제목: '카메라 권한 안내',
        내용: '카메라를 사용할 수 없어 [3D자유회전] 또는 [직접그리기] 모드로 전환합니다.\n(사유: ' + (err.message || '권한 거부 또는 장치 없음') + ')',
        확인텍스트: '3D뷰어 열기',
        취소텍스트: '그림판 열기',
        onConfirm: () => 입력소스전환('3D뷰어'),
        onCancel: () => 입력소스전환('그림판')
      });
    }
  }

  function 웹캠끄기() {
    if (웹캠스트림) {
      웹캠스트림.getTracks().forEach((t) => t.stop());
      웹캠스트림 = null;
    }
    const videoEl = document.getElementById('비디오_웹캠');
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl.classList.add('hidden');
    }
  }

  function three지오메트리생성(도형명) {
    if (도형명 === '원뿔') {
      return new THREE.ConeGeometry(1.15, 2.2, 40);
    }
    if (도형명 === '구') {
      return new THREE.SphereGeometry(1.3, 40, 32);
    }
    return new THREE.CylinderGeometry(1.05, 1.05, 2.1, 40);
  }

  function three재질생성(도형명) {
    const 색상맵 = { 원기둥: 0x10b981, 원뿔: 0xf59e0b, 구: 0x0ea5e9 };
    return new THREE.MeshStandardMaterial({
      color: 색상맵[도형명] || 0x6366f1,
      roughness: 0.35,
      metalness: 0.12
    });
  }

  function three회전동기화() {
    if (!threeMesh) return;
    threeMesh.rotation.order = 'YXZ';
    threeMesh.rotation.x = three회전각.x;
    threeMesh.rotation.y = three회전각.y;
  }

  function three크기적용(새배율) {
    const 제한배율 = Math.max(0.4, Math.min(1.5, Number(새배율) || 0.65));
    현재3D배율 = Number(제한배율.toFixed(2));
    if (threeMesh) {
      threeMesh.scale.setScalar(현재3D배율);
      threeMesh.position.y = 0.25;
      three회전동기화();
    }
    const 슬라이더 = document.getElementById('슬라이더_3D크기');
    if (슬라이더 && Number(슬라이더.value) !== 현재3D배율) {
      슬라이더.value = String(현재3D배율);
    }
    const 라벨 = document.getElementById('라벨_3D크기');
    if (라벨) {
      라벨.textContent = `${Math.round(현재3D배율 * 100)}%`;
    }
  }

  function three뷰어초기화및시작() {
    const canvas = document.getElementById('캔버스_3D뷰어');
    if (!canvas || typeof THREE === 'undefined') return;

    canvas.style.touchAction = 'none';

    if (!threeRenderer) {
      threeScene = new THREE.Scene();
      threeScene.background = new THREE.Color(0x0f172a);

      const width = canvas.clientWidth || canvas.width || 480;
      const height = canvas.clientHeight || canvas.height || 320;
      threeCamera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
      threeCamera.position.set(0, 0.35, 4.6);

      const ambient = new THREE.AmbientLight(0xffffff, 0.85);
      threeScene.add(ambient);
      const dir1 = new THREE.DirectionalLight(0xffffff, 0.9);
      dir1.position.set(3, 4, 5);
      threeScene.add(dir1);
      const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.45);
      dir2.position.set(-4, -2, -3);
      threeScene.add(dir2);

      threeRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      threeRenderer.setSize(canvas.width, canvas.height, false);

      threeMesh = new THREE.Mesh(three지오메트리생성(현재3D도형), three재질생성(현재3D도형));
      threeMesh.position.y = 0.25;
      three회전동기화();
      threeScene.add(threeMesh);

      const 좌표추출 = (e) => {
        if (e.touches && e.touches.length > 0) {
          return { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
        if (e.changedTouches && e.changedTouches.length > 0) {
          return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
        }
        return { x: e.clientX, y: e.clientY };
      };

      const 포인터다운 = (e) => {
        if (입력소스모드 !== '3D뷰어') return;
        three드래그중 = true;
        canvas.style.cursor = 'grabbing';
        three이전포인터 = 좌표추출(e);
      };

      const 포인터이동 = (e) => {
        if (!three드래그중 || !threeMesh || 입력소스모드 !== '3D뷰어') return;
        if (e.cancelable) e.preventDefault();
        const pt = 좌표추출(e);
        const dx = pt.x - three이전포인터.x;
        const dy = pt.y - three이전포인터.y;
        three이전포인터 = pt;

        three회전각.y += dx * 0.018;
        three회전각.x = Math.max(-Math.PI * 0.85, Math.min(Math.PI * 0.85, three회전각.x + dy * 0.018));
        three회전동기화();
      };

      const 포인터업 = () => {
        if (!three드래그중) return;
        three드래그중 = false;
        canvas.style.cursor = 'grab';
      };

      canvas.addEventListener('mousedown', 포인터다운);
      window.addEventListener('mousemove', 포인터이동);
      window.addEventListener('mouseup', 포인터업);

      canvas.addEventListener('touchstart', 포인터다운, { passive: true });
      window.addEventListener('touchmove', 포인터이동, { passive: false });
      window.addEventListener('touchend', 포인터업);
      window.addEventListener('touchcancel', 포인터업);
    }

    three도형변경(현재3D도형);

    if (!threeAnimId) {
      const 렌더루프 = () => {
        threeAnimId = requestAnimationFrame(렌더루프);
        if (threeRenderer && threeScene && threeCamera) {
          three회전동기화();
          threeRenderer.render(threeScene, threeCamera);
        }
      };
      렌더루프();
    }
    실시간판별루프시작();
  }

  function three도형변경(도형명) {
    현재3D도형 = 도형이름정규화(도형명);
    document.querySelectorAll('.버튼_3D도형선택').forEach((btn) => {
      btn.className = btn.dataset.shape3d === 현재3D도형
        ? '버튼_3D도형선택 px-2.5 py-1 bg-indigo-600 text-white text-xs font-bold rounded-lg'
        : '버튼_3D도형선택 px-2.5 py-1 bg-white text-slate-700 border border-slate-300 text-xs font-bold rounded-lg';
    });
    if (!threeMesh) return;
    threeMesh.geometry.dispose();
    threeMesh.material.dispose();
    threeMesh.geometry = three지오메트리생성(현재3D도형);
    threeMesh.material = three재질생성(현재3D도형);
    three회전동기화();
    three크기적용(현재3D배율);
  }

  function 그림판초기화(전체지우기 = true) {
    const canvas = document.getElementById('캔버스_입력');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (전체지우기 || !canvas.dataset.initialized) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      canvas.dataset.initialized = '1';
    }

    if (!canvas.dataset.drawBound) {
      canvas.dataset.drawBound = '1';
      const 좌표구하기 = (e) => {
        const rect = canvas.getBoundingClientRect();
        const pt = e.touches ? e.touches[0] : e;
        return {
          x: ((pt.clientX - rect.left) / rect.width) * canvas.width,
          y: ((pt.clientY - rect.top) / rect.height) * canvas.height
        };
      };
      const 시작 = (e) => {
        if (입력소스모드 !== '그림판') return;
        그림판그리는중 = true;
        그림판마지막좌표 = 좌표구하기(e);
      };
      const 이동 = (e) => {
        if (!그림판그리는중 || 입력소스모드 !== '그림판') return;
        const pos = 좌표구하기(e);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(그림판마지막좌표.x, 그림판마지막좌표.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        그림판마지막좌표 = pos;
      };
      const 끝 = () => {
        그림판그리는중 = false;
        그림판마지막좌표 = null;
      };

      canvas.addEventListener('mousedown', 시작);
      canvas.addEventListener('mousemove', 이동);
      window.addEventListener('mouseup', 끝);
      canvas.addEventListener('touchstart', (e) => { e.preventDefault(); 시작(e); }, { passive: false });
      canvas.addEventListener('touchmove', (e) => { e.preventDefault(); 이동(e); }, { passive: false });
      window.addEventListener('touchend', 끝);
    }
    실시간판별루프시작();
  }

  function 현재입력소스엘리먼트가져오기() {
    if (입력소스모드 === '웹캠') {
      const v = document.getElementById('비디오_웹캠');
      if (웹캠스트림 && v && v.readyState >= 2) return v;
      return null;
    }
    if (입력소스모드 === '3D뷰어') {
      const c3 = document.getElementById('캔버스_3D뷰어');
      return c3 || null;
    }
    const c = document.getElementById('캔버스_입력');
    return c || null;
  }

  function 현재화면스냅샷DataURL() {
    const out = document.createElement('canvas');
    out.width = 240;
    out.height = 180;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, out.width, out.height);

    if (입력소스모드 === '3D뷰어') {
      const c3 = document.getElementById('캔버스_3D뷰어');
      if (threeRenderer && threeScene && threeCamera) {
        try {
          three회전동기화();
          threeRenderer.render(threeScene, threeCamera);
        } catch (_) {}
      }
      if (c3) {
        try {
          ctx.drawImage(c3, 0, 0, out.width, out.height);
          return out.toDataURL('image/jpeg', 0.72);
        } catch (_) {}
      }
    }

    const src = 현재입력소스엘리먼트가져오기();
    if (src) {
      try {
        if (입력소스모드 === '웹캠') {
          ctx.save();
          ctx.translate(out.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(src, 0, 0, out.width, out.height);
          ctx.restore();
        } else {
          ctx.drawImage(src, 0, 0, out.width, out.height);
        }
      } catch (_) {}
    }
    return out.toDataURL('image/jpeg', 0.72);
  }

  function 임베딩추출(srcEl) {
    if (!모바일넷모델 || !srcEl) return null;
    return tf.tidy(() => {
      let imgTensor = tf.browser.fromPixels(srcEl);
      if (입력소스모드 === '웹캠') {
        imgTensor = imgTensor.reverse(1);
      }
      return 모바일넷모델.infer(imgTensor, true);
    });
  }

  async function 도형샘플학습하기(도형명) {
    const 정제도형 = 도형이름정규화(도형명);
    const 주체 = 현재주체데이터();
    const srcEl = 현재입력소스엘리먼트가져오기();

    if (!srcEl) {
      모달열기({
        아이콘: '⚠️',
        제목: '입력 화면이 비어 있어요',
        내용: '카메라를 켜거나, 3D 자유회전 / 직접 그리기 / 사진 파일을 선택한 뒤 학습해 주세요.',
        확인텍스트: '확인',
        취소표시: false
      });
      return;
    }

    if (도형필수학습완료여부(주체, 정제도형)) {
      모달열기({
        아이콘: '✅',
        제목: `${정제도형} 필수 15장 완료`,
        내용: `${정제도형}은 물건 5장·그림 5장·3D 5장(총 15장)을 이미 완료했습니다. 추가 학습을 원하시면 15/30/50장 구간 보너스를 노려보세요!`,
        확인텍스트: '계속 추가 학습',
        취소텍스트: '닫기',
        onConfirm: () => 도형샘플실제추가(정제도형, srcEl, 주체)
      });
      return;
    }

    await 도형샘플실제추가(정제도형, srcEl, 주체);
  }

  async function 도형샘플실제추가(도형명, srcEl, 주체) {
    const 정제도형 = 도형이름정규화(도형명);
    let 학습성공 = false;
    if (AI준비완료) {
      try {
        const 임베딩 = 임베딩추출(srcEl);
        if (임베딩) {
          knn분류기.addExample(임베딩, 정제도형);
          임베딩.dispose();
          학습성공 = true;
        }
      } catch (_) {}
    }
    if (!학습성공) {
      학습성공 = true;
    }

    const 유형 = 유형이름정규화(현재자료유형);
    주체.학습카운트[정제도형][유형] = (주체.학습카운트[정제도형][유형] || 0) + 1;
    도형학습점수동기화(주체, 정제도형);

    const 스냅샷 = 현재화면스냅샷DataURL();
    const 라벨 = 현재주체라벨가져오기();
    const 새항목 = 갤러리항목정규화({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      주체라벨: 라벨,
      도형: 정제도형,
      유형,
      이미지DataURL: 스냅샷
    });
    if (새항목) {
      앱상태.수집갤러리.push(새항목);
      if (앱상태.수집갤러리.length > 60) {
        앱상태.수집갤러리 = 앱상태.수집갤러리.slice(-60);
      }
    }

    로컬저장하기();
    전체UI갱신();

    await 원격참여자안전저장(앱상태.활동단위, 앱상태.현재참여자번호, 주체);
    if (새항목) {
      await 원격갤러리안전저장(새항목);
    }
  }

  async function 현재화면판별하기() {
    const srcEl = 현재입력소스엘리먼트가져오기();
    if (!srcEl) {
      return { label: '대기 중', confidence: 0 };
    }

    if (AI준비완료 && knn분류기 && knn분류기.getNumClasses() > 0) {
      try {
        const 임베딩 = 임베딩추출(srcEl);
        if (임베딩) {
          const res = await knn분류기.predictClass(임베딩, 3);
          임베딩.dispose();
          const conf = Math.round(((res.confidences && res.confidences[res.label]) || 0.75) * 100);
          return { label: 도형이름정규화(res.label), confidence: Math.max(55, Math.min(99, conf)) };
        }
      } catch (_) {}
    }

    const 주체 = 현재주체데이터();
    const 가능도형 = 도형목록.filter((s) => 도형총학습장수가져오기(주체, s) > 0);
    const 풀 = 가능도형.length > 0 ? 가능도형 : 도형목록;
    const idx = Math.floor(Date.now() / 1800) % 풀.length;
    return { label: 풀[idx], confidence: 78 };
  }

  function 실시간판별루프시작() {
    if (실시간판별타이머) clearInterval(실시간판별타이머);
    실시간판별타이머 = setInterval(async () => {
      const 판정 = await 현재화면판별하기();
      const 오버레이 = document.getElementById('오버레이_실시간판독');
      const 결과El = document.getElementById('텍스트_실시간판별결과');
      const 확신El = document.getElementById('텍스트_판별확신도');

      if (판정.label !== '대기 중') {
        오버레이?.classList.remove('hidden');
        if (결과El) 결과El.textContent = 판정.label;
        if (확신El) 확신El.textContent = `${판정.confidence}%`;
      } else {
        오버레이?.classList.add('hidden');
      }

      if (일단계테스트활성) {
        일단계현재예측도형 = 판정.label;
        일단계현재예측확률 = 판정.confidence;
        const txt1 = document.getElementById('텍스트_1단계테스트판별');
        if (txt1) {
          txt1.textContent = 판정.label === '대기 중' ? '사물을 비춰주세요' : `${판정.label} (${판정.confidence}%)`;
        }
      }

      if (이단계검수활성) {
        이단계현재예측도형 = 판정.label;
        이단계통관화면갱신(판정.label, 판정.confidence);
      }
    }, 650);
  }

  function 일단계테스트시작() {
    일단계테스트활성 = true;
    일단계테스트통계 = { 맞음: 0, 틀림: 0 };
    const 맞음El = document.getElementById('카운트_1단계맞음');
    const 틀림El = document.getElementById('카운트_1단계틀림');
    if (맞음El) 맞음El.textContent = '0';
    if (틀림El) 틀림El.textContent = '0';
    document.getElementById('영역_1단계오답교정')?.classList.add('hidden');
    document.getElementById('영역_1단계결과')?.classList.add('hidden');
    document.getElementById('영역_1단계테스트')?.classList.remove('hidden');
    실시간판별루프시작();
  }

  function 일단계테스트종료() {
    일단계테스트활성 = false;
    document.getElementById('영역_1단계테스트')?.classList.add('hidden');
    document.getElementById('영역_1단계오답교정')?.classList.add('hidden');

    const 총시도 = 일단계테스트통계.맞음 + 일단계테스트통계.틀림;
    const 사전보정 = Math.round((앱상태.사전학습비중 || 0) * 0.15);
    const 원시율 = 총시도 > 0 ? Math.round((일단계테스트통계.맞음 / 총시도) * 100) : 0;
    const 최종인식률 = 총시도 > 0 ? Math.min(100, 원시율 + 사전보정) : 0;

    const 요약El = document.getElementById('텍스트_1단계결과요약');
    const 인식률El = document.getElementById('텍스트_1단계인식률');
    if (요약El) {
      요약El.textContent =
        `맞은 개수 ${일단계테스트통계.맞음}개 / 틀린 개수 ${일단계테스트통계.틀림}개 (사전학습 가산 +${사전보정}%p 반영)`;
    }
    if (인식률El) 인식률El.textContent = `${최종인식률}%`;

    const 메시지El = document.getElementById('메시지_1단계합격여부');
    const 추가학습Btn = document.getElementById('버튼_추가학습시키기');
    const 이단계Btn = document.getElementById('버튼_2단계이동');
    const 교사보고Btn = document.getElementById('버튼_1단계완료교사보고');

    const 합격여부 = 총시도 > 0 && 최종인식률 >= 앱상태.통과기준선;
    if (합격여부) {
      앱상태.단계해금.이단계 = true;
      로컬저장하기();
      if (메시지El) {
        메시지El.className = 'p-3.5 rounded-xl text-sm font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200';
        메시지El.textContent = `🎉 통과 기준선(${앱상태.통과기준선}%)을 달성했습니다! 2단계 AI 세관원 교차 검수로 넘어갈 수 있습니다.`;
      }
      추가학습Btn?.classList.add('hidden');
      이단계Btn?.classList.remove('hidden');
      교사보고Btn?.classList.add('hidden');
    } else {
      if (메시지El) {
        메시지El.className = 'p-3.5 rounded-xl text-sm font-semibold bg-amber-50 text-amber-900 border border-amber-200';
        메시지El.textContent = `아직 통과 기준선(${앱상태.통과기준선}%)에 도달하지 못했습니다. [추가학습시키기]로 샘플을 더 늘려 보세요!`;
      }
      추가학습Btn?.classList.remove('hidden');
      이단계Btn?.classList.add('hidden');
      교사보고Btn?.classList.remove('hidden');
    }

    document.getElementById('영역_1단계결과')?.classList.remove('hidden');
    전체UI갱신();
  }

  function 이단계통관화면갱신(예측도형, 확신도) {
    const 담당국가 = document.getElementById('선택_담당국가')?.value;
    const 박스 = document.getElementById('박스_통관판정결과');
    const 스탬프 = document.getElementById('배지_통관스탬프');
    const 문구 = document.getElementById('텍스트_통관안내문구');
    if (!박스 || !스탬프 || !문구) return;

    if (!예측도형 || 예측도형 === '대기 중') {
      박스.className = 'rounded-2xl p-5 border-2 border-slate-300 bg-slate-50 text-center space-y-2 relative overflow-hidden';
      스탬프.className = 'inline-block px-3.5 py-1 rounded-full bg-slate-600 text-white font-bold text-xs';
      스탬프.textContent = '검수 대기 중';
      문구.textContent = '카메라나 3D 뷰어·그림판에 물건을 보여주세요';
      return;
    }

    const 수출허가 = 예측도형 === 담당국가;
    if (수출허가) {
      박스.className = 'rounded-2xl p-5 border-2 border-emerald-500 bg-emerald-50 text-center space-y-2 relative overflow-hidden';
      스탬프.className = 'inline-block px-3.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-xs 도장-애니메이션';
      스탬프.textContent = '✅ 수출 승인';
      문구.textContent = `[${예측도형}] 판별 (${확신도}%) — ${담당국가} 나라 수출 가능!`;
    } else {
      박스.className = 'rounded-2xl p-5 border-2 border-rose-500 bg-rose-50 text-center space-y-2 relative overflow-hidden';
      스탬프.className = 'inline-block px-3.5 py-1 rounded-full bg-rose-600 text-white font-bold text-xs 도장-애니메이션';
      스탬프.textContent = '🚫 반송 · 수출 불가';
      문구.textContent = `[${예측도형}] 판별 (${확신도}%) — ${담당국가} 나라에서는 수출 불가!`;
    }
  }

  function 이단계검수시작() {
    이단계검수활성 = true;
    이단계검수통계 = { 맞음: 0, 틀림: 0 };
    const 맞음El = document.getElementById('카운트_2단계맞음');
    const 틀림El = document.getElementById('카운트_2단계틀림');
    if (맞음El) 맞음El.textContent = '0';
    if (틀림El) 틀림El.textContent = '0';
    document.getElementById('영역_2단계오답교정')?.classList.add('hidden');
    document.getElementById('영역_2단계최종결과')?.classList.add('hidden');
    document.getElementById('영역_2단계시작전')?.classList.add('hidden');
    document.getElementById('영역_2단계진행중')?.classList.remove('hidden');
    실시간판별루프시작();
  }

  function 이단계순위렌더() {
    const 컨테이너 = document.getElementById('영역_2단계순위목록');
    if (!컨테이너) return;

    const 단위 = 단위정규화(앱상태.활동단위);
    const 최대 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    const 목록 = [];
    for (let i = 1; i <= 최대; i++) {
      const d = 주체데이터보장(단위, i);
      목록.push({
        라벨: 현재주체라벨가져오기(단위, i),
        코인: Number(d.코인 ?? 500)
      });
    }
    목록.sort((a, b) => b.코인 - a.코인);
    const 메달 = ['🥇', '🥈', '🥉'];

    컨테이너.innerHTML = 목록.map((item, idx) => `
      <div class="bg-slate-800 border ${idx === 0 ? 'border-amber-400' : 'border-slate-700'} rounded-xl p-3 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-lg">${메달[idx] || `${idx + 1}위`}</span>
          <span class="font-bold text-sm text-white">${item.라벨}</span>
        </div>
        <span class="text-sm font-bold text-amber-300">🪙 ${item.코인} 코인</span>
      </div>
    `).join('');
  }

  function 친구도형갤러리모달열기() {
    const 항목들 = (앱상태.수집갤러리 || []).map(갤러리항목정규화).filter(Boolean).reverse();
    const 요약 = 항목들.length > 0
      ? `총 ${항목들.length}장의 도형 사진이 모여 있습니다.\n최근 촬영: ${항목들.slice(0, 6).map((g) => `${g.주체라벨}(${g.도형}·${g.유형})`).join(', ')}`
      : '아직 수집된 도형 사진이 없습니다.';

    모달열기({
      아이콘: '🖼️',
      제목: '다른 친구들이 찍은 도형 보기',
      내용: 요약,
      확인텍스트: '닫기',
      취소표시: false
    });

    const 내용El = document.getElementById('모달_내용');
    if (!내용El) return;

    let 기존그리드 = document.getElementById('모달_친구갤러리그리드');
    if (기존그리드) 기존그리드.remove();

    if (항목들.length > 0) {
      const 그리드 = document.createElement('div');
      그리드.id = '모달_친구갤러리그리드';
      그리드.className = 'grid grid-cols-3 gap-2 max-h-64 overflow-y-auto pt-2';
      그리드.innerHTML = 항목들.map((g) => `
        <div class="bg-slate-100 rounded-xl overflow-hidden border border-slate-200">
          <img src="${g.이미지DataURL}" alt="${g.도형}" class="w-full aspect-square object-cover bg-slate-900" />
          <div class="p-1.5 text-[10px] leading-tight">
            <div class="font-bold text-slate-800 truncate">${g.도형} (${g.유형})</div>
            <div class="text-slate-500 truncate">${g.주체라벨}</div>
          </div>
        </div>
      `).join('');
      내용El.insertAdjacentElement('afterend', 그리드);
    }
  }

  function 이단계검수종료() {
    이단계검수활성 = false;
    document.getElementById('영역_2단계진행중')?.classList.add('hidden');
    document.getElementById('영역_2단계오답교정')?.classList.add('hidden');

    const 총건수 = 이단계검수통계.맞음 + 이단계검수통계.틀림;
    const 인식률 = 총건수 > 0 ? Math.round((이단계검수통계.맞음 / 총건수) * 100) : 0;
    const 주체 = 현재주체데이터();

    const 총건수El = document.getElementById('결과_2단계총건수');
    const 인식률El = document.getElementById('결과_2단계인식률');
    const 코인El = document.getElementById('결과_2단계최종코인');
    if (총건수El) 총건수El.textContent = `${총건수}건`;
    if (인식률El) 인식률El.textContent = `${인식률}%`;
    if (코인El) 코인El.textContent = `${주체.코인} 코인`;

    const 결과박스 = document.getElementById('영역_2단계최종결과');
    if (결과박스) {
      if (!document.getElementById('영역_2단계순위목록')) {
        const 순위래퍼 = document.createElement('div');
        순위래퍼.className = 'space-y-2 pt-1';
        순위래퍼.innerHTML = `
          <div class="text-xs font-bold text-slate-300">📊 2단계까지의 순위 & 점수</div>
          <div id="영역_2단계순위목록" class="grid grid-cols-1 sm:grid-cols-2 gap-2"></div>
        `;
        const 버튼줄 = document.getElementById('버튼_2단계교사확인')?.parentElement;
        if (버튼줄) {
          결과박스.insertBefore(순위래퍼, 버튼줄);
        } else {
          결과박스.appendChild(순위래퍼);
        }
      }

      const 교사확인Btn = document.getElementById('버튼_2단계교사확인');
      if (교사확인Btn) {
        교사확인Btn.textContent = '🖼️ 다른 친구들이 찍은 도형 보기 (갤러리 열기)';
        교사확인Btn.className = 'px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition';
        교사확인Btn.onclick = () => 친구도형갤러리모달열기();
      }
    }

    이단계순위렌더();
    document.getElementById('영역_2단계최종결과')?.classList.remove('hidden');
    전체UI갱신();
  }

  function 삼단계이유체크박스렌더(도형명) {
    const 정제도형 = 도형이름정규화(도형명);
    const 기준목록 = 교과서정의기준[정제도형] || [];
    const 단상컨테이너 = document.getElementById('목록_교과서이유체크박스');
    const 자리컨테이너 = document.getElementById('목록_자리학생이유체크');

    if (단상컨테이너) {
      단상컨테이너.innerHTML = 기준목록.map((item) => `
        <label class="flex items-start gap-2 cursor-pointer bg-slate-800/70 p-2 rounded-lg border border-slate-700">
          <input type="checkbox" value="${item.text}" class="체크_단상교과서이유 mt-0.5 accent-rose-500" />
          <span>${item.text}</span>
        </label>
      `).join('');
    }

    if (자리컨테이너) {
      자리컨테이너.innerHTML = 기준목록.map((item) => `
        <label class="flex items-start gap-2 cursor-pointer bg-white p-1.5 rounded border border-slate-200">
          <input type="checkbox" value="${item.text}" class="체크_자리학생이유 mt-0.5 accent-indigo-600" />
          <span>${item.text}</span>
        </label>
      `).join('');
    }
  }

  function 수집갤러리중에서사진가져오기(출제도형) {
    const 정제도형 = 도형이름정규화(출제도형);
    const 정규목록 = (앱상태.수집갤러리 || []).map(갤러리항목정규화).filter(Boolean);
    const 도형일치 = 정규목록.filter((g) => g.도형 === 정제도형);
    const 풀 = 도형일치.length > 0 ? 도형일치 : 정규목록;
    if (풀.length > 0) {
      return 풀[Math.floor(Math.random() * 풀.length)];
    }
    return null;
  }

  async function 삼단계문제출제하기(출제도형) {
    const 정제도형 = 도형이름정규화(출제도형);
    if (typeof 원격갤러리불러오기 === 'function') {
      try {
        const 원격갤 = await 원격갤러리불러오기(현재방코드);
        if (Array.isArray(원격갤) && 원격갤.length > 0) {
          const 변환 = 원격갤.map(원격갤러리항목변환).filter(Boolean);
          const 맵 = new Map();
          앱상태.수집갤러리.forEach((x) => {
            const j = 갤러리항목정규화(x);
            if (j) 맵.set(j.id, j);
          });
          변환.forEach((x) => 맵.set(x.id, x));
          앱상태.수집갤러리 = Array.from(맵.values()).slice(-60);
        }
      } catch (_) {}
    }

    let 선택자료 = 수집갤러리중에서사진가져오기(정제도형);
    if (!선택자료) {
      const 기본색상 = { 원기둥: '%2310b981', 원뿔: '%23f59e0b', 구: '%230ea5e9' };
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='260'><rect width='100%25' height='100%25' fill='%230f172a'/><text x='50%25' y='46%25' dominant-baseline='middle' text-anchor='middle' fill='${기본색상[정제도형] || '%23ffffff'}' font-size='36' font-family='sans-serif' font-weight='bold'>${정제도형} 샘플</text><text x='50%25' y='62%25' dominant-baseline='middle' text-anchor='middle' fill='%23cbd5e1' font-size='16' font-family='sans-serif'>교과서 정의 기준으로 O/X 판정</text></svg>`;
      선택자료 = {
        주체라벨: '기본 샘플',
        도형: 정제도형,
        유형: '샘플',
        이미지DataURL: `data:image/svg+xml;utf8,${svg}`
      };
    }

    const 단위 = 단위정규화(앱상태.삼단계설정.활동단위);
    const 최대 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    const 순서번호 = ((Math.max(1, parseInt(앱상태.삼단계설정.현재순서번호, 10) || 1) - 1) % 최대) + 1;
    const 발표자라벨 = 현재주체라벨가져오기(단위, 순서번호);

    삼단계현재문항 = {
      출제도형: 정제도형,
      이미지DataURL: 선택자료.이미지DataURL,
      image_data: 선택자료.이미지DataURL,
      출처라벨: `${선택자료.주체라벨} · ${선택자료.유형}`,
      발표자번호: 순서번호,
      발표자라벨,
      동시제출목록: []
    };

    삼단계원격문항반영();
    await 원격방안전저장(삼단계현재문항);
  }

  function 삼단계원격문항반영() {
    if (!삼단계현재문항) return;
    const 문항이미지 = 이미지데이터정규화(삼단계현재문항);
    const 문항도형 = 도형이름정규화(삼단계현재문항.출제도형 || 삼단계현재문항.shape_type || 삼단계현재문항.도형);

    const imgEl = document.getElementById('이미지_3단계문제');
    const 대기El = document.getElementById('안내_3단계이미지대기');
    if (imgEl && 문항이미지) {
      imgEl.src = 문항이미지;
      imgEl.classList.remove('hidden');
    }
    if (대기El) {
      대기El.classList.add('hidden');
    }

    const 유형배지 = document.getElementById('배지_3단계문제유형');
    const 출처텍스트 = document.getElementById('텍스트_3단계자료출처');
    const 발표자라벨El = document.getElementById('라벨_단상발표자');
    if (유형배지) 유형배지.textContent = `출제 도형: ${문항도형}`;
    if (출처텍스트) 출처텍스트.textContent = `출처: ${삼단계현재문항.출처라벨 || '수집 사진'}`;
    if (발표자라벨El) 발표자라벨El.textContent = 삼단계현재문항.발표자라벨 || '참가자';

    const 단위 = 단위정규화(앱상태.삼단계설정.활동단위);
    const 최대 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    const 진행문항 = (앱상태.삼단계설정.현재순서진행문항 || 0) + 1;
    const 진행배지 = document.getElementById('배지_3단계진행상황');
    if (진행배지) {
      진행배지.textContent =
        `현재 차례: ${삼단계현재문항.발표자라벨 || ''} (${진행문항} / ${앱상태.삼단계설정.문항수}문항 · 총 ${최대}${단위 === '모둠별' ? '모둠' : '명'})`;
    }

    삼단계이유체크박스렌더(문항도형);
    삼단계단상선택OX = null;
    document.getElementById('영역_3단계교과서이유')?.classList.add('hidden');
    document.getElementById('영역_3단계교사채점')?.classList.add('hidden');
    document.getElementById('영역_자리학생이유')?.classList.add('hidden');
    document.getElementById('패널_3단계교사판정')?.classList.add('hidden');

    동시제출목록갱신();
  }

  function 동시제출목록갱신() {
    const 목록El = document.getElementById('목록_동시제출현황');
    const 카운트El = document.getElementById('카운트_동시제출수');
    if (!목록El || !카운트El) return;

    const 제출목록 = (삼단계현재문항 && 삼단계현재문항.동시제출목록) || [];

    카운트El.textContent = `${제출목록.length}건 제출됨`;
    if (제출목록.length === 0) {
      목록El.innerHTML = '<p class="text-slate-400">아직 제출된 답안이 없습니다.</p>';
      return;
    }

    목록El.innerHTML = 제출목록.map((item) => {
      const 이유요약 = item.선택OX === 'X' && item.이유목록 && item.이유목록.length > 0
        ? ` <span class="text-rose-600">[${item.이유목록.join(', ')}]</span>`
        : '';
      return `<div class="bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
        <strong>${item.주체라벨}</strong>: <span class="font-bold ${item.선택OX === 'O' ? 'text-emerald-700' : 'text-rose-700'}">${item.선택OX}</span>${이유요약}
      </div>`;
    }).join('');
  }

  async function 삼단계교사채점완료(단상정답여부) {
    if (!삼단계현재문항) return;

    const 단위 = 단위정규화(앱상태.삼단계설정.활동단위);
    const 단상번호 = Math.max(1, parseInt(삼단계현재문항.발표자번호, 10) || 1);
    const 실제정답OX = 삼단계단상선택OX
      ? (단상정답여부 ? 삼단계단상선택OX : (삼단계단상선택OX === 'O' ? 'X' : 'O'))
      : 'O';

    if (단상정답여부) {
      const 단상대상 = 코인적립대상가져오기(3, 단위, 단상번호);
      const 발표주체 = 주체데이터보장(단상대상.단위, 단상대상.번호);
      발표주체.코인 = Number(발표주체.코인 ?? 500) + 20;
      await 원격참여자안전저장(단상대상.단위, 단상대상.번호, 발표주체);
    }

    let 보너스획득자 = [];
    for (const 제출 of (삼단계현재문항.동시제출목록 || [])) {
      if (제출.선택OX === 실제정답OX) {
        const 자리대상 = 코인적립대상가져오기(3, 단위, 제출.번호, 제출);
        const 참여주체 = 주체데이터보장(자리대상.단위, 자리대상.번호);
        참여주체.코인 = Number(참여주체.코인 ?? 500) + 10;
        보너스획득자.push(
          삼단계점수모둠합산여부()
            ? `${제출.번호}번→${자리대상.번호}모둠`
            : 제출.주체라벨
        );
        await 원격참여자안전저장(자리대상.단위, 자리대상.번호, 참여주체);
      }
    }

    앱상태.삼단계설정.현재순서진행문항 = (앱상태.삼단계설정.현재순서진행문항 || 0) + 1;
    const 최대 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    if (앱상태.삼단계설정.현재순서진행문항 >= 앱상태.삼단계설정.문항수) {
      앱상태.삼단계설정.현재순서진행문항 = 0;
      앱상태.삼단계설정.현재순서번호 = (앱상태.삼단계설정.현재순서번호 % 최대) + 1;
    }

    삼단계현재문항 = null;
    document.getElementById('패널_3단계교사판정')?.classList.add('hidden');
    document.getElementById('이미지_3단계문제')?.classList.add('hidden');
    document.getElementById('안내_3단계이미지대기')?.classList.remove('hidden');

    await 원격방안전저장(null);
    전체UI갱신();

    모달열기({
      아이콘: 단상정답여부 ? '🎉' : '📘',
      제목: '3단계 채점 및 코인 정산 완료',
      내용: `${단상정답여부 ? '단상 발표 정답! (+20 코인)\n' : '단상 판정을 다음 문제 기준으로 기록했습니다.\n'}자리 동시 참여 정답자(+10 코인): ${보너스획득자.length > 0 ? 보너스획득자.join(', ') : '없음'}`,
      확인텍스트: '다음 문제 출제하기',
      취소표시: false
    });
  }

  async function 삼단계최종순위공개() {
    if (typeof 원격참가자목록불러오기 === 'function') {
      try {
        const 원격참여자목록 = await 원격참가자목록불러오기(현재방코드);
        if (Array.isArray(원격참여자목록)) {
          원격참여자목록.forEach((행) => {
            const 변환 = 원격행참여자키변환(행);
            if (변환) {
              앱상태.참여자데이터[변환.키] = 변환.데이터;
            }
          });
        }
      } catch (_) {}
    }

    const 합산모둠단위 = 삼단계점수모둠합산여부() || 단위정규화(앱상태.삼단계설정.활동단위) === '모둠별';
    const 단위 = 합산모둠단위 ? '모둠별' : '학생 개인별';
    const 최대 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    const 목록 = [];

    for (let i = 1; i <= 최대; i++) {
      const d = 주체데이터보장(단위, i);
      목록.push({
        라벨: 현재주체라벨가져오기(단위, i),
        코인: Number(d.코인 ?? 500)
      });
    }
    목록.sort((a, b) => b.코인 - a.코인);

    const 순위컨테이너 = document.getElementById('테이블_최종점수공개');
    if (순위컨테이너) {
      const 메달 = ['🥇', '🥈', '🥉'];
      순위컨테이너.innerHTML = 목록.map((item, idx) => `
        <div class="bg-slate-800 border ${idx === 0 ? 'border-amber-400' : 'border-slate-700'} rounded-2xl p-4 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <span class="text-2xl">${메달[idx] || `${idx + 1}위`}</span>
            <div>
              <div class="font-bold text-base text-white">${item.라벨}</div>
              <div class="text-xs text-slate-400">${idx + 1}등</div>
            </div>
          </div>
          <div class="text-lg font-bold text-amber-300">🪙 ${item.코인} 코인</div>
        </div>
      `).join('');
    }

    document.getElementById('영역_3단계최종순위')?.classList.remove('hidden');
  }

  function 단계전환(목표단계) {
    if (목표단계 === 2 && !앱상태.단계해금.이단계) {
      모달열기({
        아이콘: '🔒',
        제목: '2단계 잠금 상태',
        내용: `1단계에서 원기둥·원뿔·구 필수 학습(각 유형별 5장, 도형별 15장)을 마친 뒤 [AI테스트하기]에서 통과 기준선(${앱상태.통과기준선}%)을 넘기면 2단계가 열립니다!`,
        확인텍스트: '확인',
        취소표시: false
      });
      return;
    }
    if (목표단계 === 3 && !앱상태.단계해금.삼단계) {
      모달열기({
        아이콘: '🔒',
        제목: '3단계 잠금 상태',
        내용: '3단계는 교사 관리 화면의 [3. 3단계 전환 & 개인 QR 발급]에서 해금할 수 있습니다.',
        확인텍스트: '확인',
        취소표시: false
      });
      return;
    }

    앱상태.현재단계 = 목표단계;
    로컬저장하기();
    전체UI갱신();
  }

  function 전체UI갱신() {
    방코드표시갱신();
    도형별학습량점수영역숨기기();

    const 단위 = 단위정규화(앱상태.활동단위);
    const 최대번호 = 단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
    if (앱상태.현재참여자번호 > 최대번호) 앱상태.현재참여자번호 = 1;

    const 단위배지 = document.getElementById('표시_활동단위배지');
    if (단위배지) 단위배지.textContent = 단위 === '모둠별' ? '모둠별' : '개인별';

    const 번호셀렉트 = document.getElementById('선택_참여자번호');
    if (번호셀렉트) {
      번호셀렉트.innerHTML = '';
      for (let i = 1; i <= 최대번호; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = 현재주체라벨가져오기(단위, i);
        if (i === 앱상태.현재참여자번호) opt.selected = true;
        번호셀렉트.appendChild(opt);
      }
    }

    const 주체 = 현재주체데이터();
    const 코인표시 = document.getElementById('표시_무역코인');
    const 기준표시 = document.getElementById('표시_통과기준선');
    const 비중표시 = document.getElementById('표시_사전비중');
    if (코인표시) 코인표시.textContent = `${주체.코인} 코인`;
    if (기준표시) 기준표시.textContent = `${앱상태.통과기준선}%`;
    if (비중표시) 비중표시.textContent = `${앱상태.사전학습비중}%`;

    const 탭1 = document.getElementById('탭_1단계');
    const 탭2 = document.getElementById('탭_2단계');
    const 탭3 = document.getElementById('탭_3단계');

    if (탭1) {
      탭1.className = `px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition ${앱상태.현재단계 === 1 ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`;
    }

    if (탭2) {
      if (앱상태.단계해금.이단계) {
        탭2.disabled = false;
        탭2.className = `px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition ${앱상태.현재단계 === 2 ? 'bg-emerald-600 text-white shadow-sm' : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'}`;
      } else {
        탭2.disabled = true;
        탭2.className = 'px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-slate-100 text-slate-400 cursor-not-allowed transition';
      }
    }

    if (탭3) {
      if (앱상태.단계해금.삼단계) {
        탭3.disabled = false;
        탭3.className = `px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition ${앱상태.현재단계 === 3 ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'}`;
      } else {
        탭3.disabled = true;
        탭3.className = 'px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-slate-100 text-slate-400 cursor-not-allowed transition';
      }
    }

    let 삼단계열림배너 = document.getElementById('배너_3단계열렸어요');
    const 삼단계안내노출가능 = 앱상태.단계해금.삼단계 && 앱상태.현재단계 !== 3 && !일단계QR접속고정;
    if (삼단계안내노출가능) {
      if (!삼단계열림배너) {
        삼단계열림배너 = document.createElement('div');
        삼단계열림배너.id = '배너_3단계열렸어요';
        삼단계열림배너.className = 'bg-purple-600 text-white rounded-2xl p-3.5 shadow-md flex flex-wrap items-center justify-between gap-3';
        삼단계열림배너.innerHTML = `
          <div class="font-bold text-xs sm:text-sm">🎉 3단계 퀴즈가 열렸어요!</div>
          <button id="버튼_3단계열렸어요진입" type="button" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm shadow transition">
            3단계가 열렸어요 →
          </button>
        `;
        const 학생화면El = document.getElementById('영역_학생화면');
        if (학생화면El) {
          학생화면El.insertAdjacentElement('afterbegin', 삼단계열림배너);
          document.getElementById('버튼_3단계열렸어요진입').onclick = () => 단계전환(3);
        }
      } else {
        삼단계열림배너.classList.remove('hidden');
      }
    } else if (삼단계열림배너) {
      삼단계열림배너.classList.add('hidden');
    }

    const 그리드12 = document.getElementById('그리드_1_2단계');
    const 패널1 = document.getElementById('패널_1단계');
    const 패널2 = document.getElementById('패널_2단계');
    const 패널3 = document.getElementById('패널_3단계');

    if (앱상태.현재단계 === 3 && 앱상태.단계해금.삼단계) {
      그리드12?.classList.add('hidden');
      패널3?.classList.remove('hidden');

      document.getElementById('패널_3단계교사판정')?.classList.add('hidden');
      const 출제버튼첫번째 = document.querySelector('.버튼_3단계도형출제');
      출제버튼첫번째?.closest('.bg-slate-50')?.classList.add('hidden');

      const 삼단위 = 단위정규화(앱상태.삼단계설정.활동단위 || 앱상태.활동단위);
      const 삼최대 = 삼단위 === '모둠별' ? 앱상태.모둠수 : 앱상태.학생수;
      const 동시셀렉트 = document.getElementById('선택_동시참여자');
      if (동시셀렉트) {
        const 기존값 = parseInt(동시셀렉트.value, 10);
        const 유지번호 = (기존값 >= 1 && 기존값 <= 삼최대)
          ? 기존값
          : (삼단위 === 앱상태.활동단위 ? 앱상태.현재참여자번호 : 1);
        동시셀렉트.innerHTML = '';
        for (let i = 1; i <= 삼최대; i++) {
          const opt = document.createElement('option');
          opt.value = i;
          opt.textContent = 현재주체라벨가져오기(삼단위, i);
          if (i === 유지번호) opt.selected = true;
          동시셀렉트.appendChild(opt);
        }
        동시참여모둠셀렉트갱신(유지번호, false);
      } else {
        동시참여모둠셀렉트갱신(1, false);
      }

      if (삼단계현재문항) {
        삼단계원격문항반영();
      } else {
        동시제출목록갱신();
      }
    } else {
      패널3?.classList.add('hidden');
      그리드12?.classList.remove('hidden');
      if (앱상태.현재단계 === 2 && 앱상태.단계해금.이단계) {
        패널1?.classList.add('hidden');
        패널2?.classList.remove('hidden');
      } else {
        패널2?.classList.add('hidden');
        패널1?.classList.remove('hidden');
      }
    }

    const 원기둥완료 = 도형필수학습완료여부(주체, '원기둥');
    const 원뿔완료 = 도형필수학습완료여부(주체, '원뿔');
    const 구완료 = 도형필수학습완료여부(주체, '구');

    ['원기둥', '원뿔', '구'].forEach((s) => {
      const 총장수 = 도형총학습장수가져오기(주체, s);
      const 점수 = 도형학습점수동기화(주체, s);
      const 카운트El = document.getElementById(`카운트_${s}`);
      const 점수El = document.getElementById(`점수_${s}`);
      if (카운트El) 카운트El.textContent = `${총장수}장`;
      if (점수El) 점수El.textContent = `+${점수}점`;

      입력유형목록.forEach((유형) => {
        const 장수 = 도형유형별장수가져오기(주체, s, 유형);
        const 진행El = document.getElementById(`진행_${s}_${유형}`);
        if (진행El) {
          진행El.textContent = `${장수} / ${필수유형별장수}장`;
          진행El.className = 장수 >= 필수유형별장수 ? 'text-emerald-600 font-bold' : 'text-slate-800 font-semibold';
        }
      });
    });

    const 원뿔열림 = 원기둥완료;
    const 구열림 = 원기둥완료 && 원뿔완료;
    const 전체필수완료 = 원기둥완료 && 원뿔완료 && 구완료;

    const btn원기둥 = document.getElementById('버튼_원기둥학습');
    const btn원뿔 = document.getElementById('버튼_원뿔학습');
    const btn구 = document.getElementById('버튼_구학습');
    const 카드원뿔 = document.getElementById('카드_학습_원뿔');
    const 카드구 = document.getElementById('카드_학습_구');

    const 상태원기둥 = document.getElementById('상태_원기둥');
    if (상태원기둥) 상태원기둥.textContent = 원기둥완료 ? '✅ 필수 15장 완료' : '진행 중';
    if (btn원기둥) {
      btn원기둥.disabled = false;
      btn원기둥.className = 'w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-sm transition';
    }

    const 상태원뿔 = document.getElementById('상태_원뿔');
    if (원뿔열림) {
      if (카드원뿔) 카드원뿔.className = 'rounded-2xl p-4 border-2 border-amber-400 bg-amber-50/40 flex flex-col justify-between space-y-3';
      if (상태원뿔) {
        상태원뿔.textContent = 원뿔완료 ? '✅ 필수 15장 완료' : '학습 가능';
        상태원뿔.className = 'text-xs font-bold text-amber-700';
      }
      if (btn원뿔) {
        btn원뿔.disabled = false;
        btn원뿔.className = 'w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold text-sm shadow-sm transition';
      }
    } else {
      if (카드원뿔) 카드원뿔.className = 'rounded-2xl p-4 border-2 border-slate-200 bg-slate-50 opacity-75 flex flex-col justify-between space-y-3';
      if (상태원뿔) {
        상태원뿔.textContent = '🔒 잠금';
        상태원뿔.className = 'text-xs font-bold text-slate-500';
      }
      if (btn원뿔) {
        btn원뿔.disabled = true;
        btn원뿔.className = 'w-full py-2.5 rounded-xl bg-slate-300 text-slate-500 font-bold text-sm cursor-not-allowed transition';
      }
    }

    const 상태구 = document.getElementById('상태_구');
    if (구열림) {
      if (카드구) 카드구.className = 'rounded-2xl p-4 border-2 border-sky-500 bg-sky-50/40 flex flex-col justify-between space-y-3';
      if (상태구) {
        상태구.textContent = 구완료 ? '✅ 필수 15장 완료' : '학습 가능';
        상태구.className = 'text-xs font-bold text-sky-700';
      }
      if (btn구) {
        btn구.disabled = false;
        btn구.className = 'w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-sm transition';
      }
    } else {
      if (카드구) 카드구.className = 'rounded-2xl p-4 border-2 border-slate-200 bg-slate-50 opacity-75 flex flex-col justify-between space-y-3';
      if (상태구) {
        상태구.textContent = '🔒 잠금';
        상태구.className = 'text-xs font-bold text-slate-500';
      }
      if (btn구) {
        btn구.disabled = true;
        btn구.className = 'w-full py-2.5 rounded-xl bg-slate-300 text-slate-500 font-bold text-sm cursor-not-allowed transition';
      }
    }

    const 테스트버튼 = document.getElementById('버튼_AI테스트하기');
    if (테스트버튼) {
      if (전체필수완료) {
        테스트버튼.disabled = false;
        테스트버튼.className = 'px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow transition shrink-0';
      } else {
        테스트버튼.disabled = true;
        테스트버튼.className = 'px-4 py-2.5 rounded-xl bg-slate-200 text-slate-400 cursor-not-allowed font-bold text-sm transition shrink-0';
      }
    }
  }

  function 이벤트연결() {
    const 번호셀렉트 = document.getElementById('선택_참여자번호');
    if (번호셀렉트) {
      번호셀렉트.onchange = (e) => {
        앱상태.현재참여자번호 = parseInt(e.target.value, 10) || 1;
        주체데이터보장(앱상태.활동단위, 앱상태.현재참여자번호);
        로컬저장하기();
        전체UI갱신();
      };
    }

    const 탭1 = document.getElementById('탭_1단계');
    const 탭2 = document.getElementById('탭_2단계');
    const 탭3 = document.getElementById('탭_3단계');
    if (탭1) 탭1.onclick = () => 단계전환(1);
    if (탭2) 탭2.onclick = () => 단계전환(2);
    if (탭3) 탭3.onclick = () => 단계전환(3);

    const 소스웹캠 = document.getElementById('소스_웹캠');
    const 소스3D = document.getElementById('소스_3D뷰어');
    const 소스그림 = document.getElementById('소스_그림판');
    const 소스파일 = document.getElementById('소스_파일');
    if (소스웹캠) 소스웹캠.onclick = () => 웹캠켜기();
    if (소스3D) 소스3D.onclick = () => 입력소스전환('3D뷰어');
    if (소스그림) 소스그림.onclick = () => 입력소스전환('그림판');
    if (소스파일) 소스파일.onclick = () => 입력소스전환('파일');

    const 카메라즉시Btn = document.getElementById('버튼_카메라즉시켜기');
    const 바로3DBtn = document.getElementById('버튼_3D바로열기');
    if (카메라즉시Btn) 카메라즉시Btn.onclick = () => 웹캠켜기();
    if (바로3DBtn) 바로3DBtn.onclick = () => 입력소스전환('3D뷰어');

    document.querySelectorAll('.버튼_자료유형선택').forEach((btn) => {
      btn.onclick = () => 자료유형자동선택(btn.dataset.type);
    });

    document.querySelectorAll('.버튼_3D도형선택').forEach((btn) => {
      btn.onclick = () => {
        if (입력소스모드 !== '3D뷰어') 입력소스전환('3D뷰어');
        three도형변경(btn.dataset.shape3d);
      };
    });

    const 대각선회전Btn = document.getElementById('버튼_3D대각선회전');
    if (대각선회전Btn) {
      대각선회전Btn.onclick = () => {
        if (입력소스모드 !== '3D뷰어') 입력소스전환('3D뷰어');
        three회전각 = {
          x: (Math.random() - 0.5) * Math.PI * 1.4,
          y: (Math.random() - 0.5) * Math.PI * 2
        };
        three회전동기화();
      };
    }

    const 각도초기화Btn = document.getElementById('버튼_3D각도초기화');
    if (각도초기화Btn) {
      각도초기화Btn.onclick = () => {
        three회전각 = { x: 0.25, y: 0.35 };
        three회전동기화();
        three크기적용(0.65);
      };
    }

    document.getElementById('버튼_3D크기축소')?.addEventListener('click', () => {
      if (입력소스모드 !== '3D뷰어') 입력소스전환('3D뷰어');
      three크기적용(현재3D배율 - 0.15);
    });

    document.getElementById('버튼_3D크기확대')?.addEventListener('click', () => {
      if (입력소스모드 !== '3D뷰어') 입력소스전환('3D뷰어');
      three크기적용(현재3D배율 + 0.15);
    });

    document.getElementById('슬라이더_3D크기')?.addEventListener('input', (e) => {
      if (입력소스모드 !== '3D뷰어') 입력소스전환('3D뷰어');
      three크기적용(parseFloat(e.target.value));
    });

    const 그림지우기Btn = document.getElementById('버튼_그림판지우기');
    if (그림지우기Btn) 그림지우기Btn.onclick = () => 그림판초기화(true);

    const 이미지파일Input = document.getElementById('입력_이미지파일');
    if (이미지파일Input) {
      이미지파일Input.onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.getElementById('캔버스_입력');
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
            const w = img.width * scale;
            const h = img.height * scale;
            ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
            실시간판별루프시작();
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      };
    }

    const 원기둥Btn = document.getElementById('버튼_원기둥학습');
    const 원뿔Btn = document.getElementById('버튼_원뿔학습');
    const 구Btn = document.getElementById('버튼_구학습');
    if (원기둥Btn) 원기둥Btn.onclick = () => 도형샘플학습하기('원기둥');
    if (원뿔Btn) 원뿔Btn.onclick = () => 도형샘플학습하기('원뿔');
    if (구Btn) 구Btn.onclick = () => 도형샘플학습하기('구');

    const 테스트시작Btn = document.getElementById('버튼_AI테스트하기');
    const 테스트멈춤Btn = document.getElementById('버튼_테스트멈추기');
    if (테스트시작Btn) 테스트시작Btn.onclick = () => 일단계테스트시작();
    if (테스트멈춤Btn) 테스트멈춤Btn.onclick = () => 일단계테스트종료();

    const 맞았어1Btn = document.getElementById('버튼_1단계맞았어');
    const 틀렸어1Btn = document.getElementById('버튼_1단계틀렸어');
    if (맞았어1Btn) {
      맞았어1Btn.onclick = () => {
        if (!일단계테스트활성) return;
        일단계테스트통계.맞음 += 1;
        const el = document.getElementById('카운트_1단계맞음');
        if (el) el.textContent = String(일단계테스트통계.맞음);
        document.getElementById('영역_1단계오답교정')?.classList.add('hidden');
      };
    }
    if (틀렸어1Btn) {
      틀렸어1Btn.onclick = () => {
        if (!일단계테스트활성) return;
        일단계테스트통계.틀림 += 1;
        const el = document.getElementById('카운트_1단계틀림');
        if (el) el.textContent = String(일단계테스트통계.틀림);
        document.getElementById('영역_1단계오답교정')?.classList.remove('hidden');
      };
    }

    document.querySelectorAll('.버튼_1단계정답선택').forEach((btn) => {
      btn.onclick = async () => {
        const 정답도형 = btn.dataset.correct;
        const srcEl = 현재입력소스엘리먼트가져오기();
        const 주체 = 현재주체데이터();
        if (srcEl) {
          await 도형샘플실제추가(정답도형, srcEl, 주체);
        }
        document.getElementById('영역_1단계오답교정')?.classList.add('hidden');
      };
    });

    const 추가학습Btn = document.getElementById('버튼_추가학습시키기');
    if (추가학습Btn) {
      추가학습Btn.onclick = () => {
        document.getElementById('영역_1단계결과')?.classList.add('hidden');
        도형목록.forEach((s) => {
          const 주체 = 현재주체데이터();
          주체.학습점수반영[s] = 0;
        });
        전체UI갱신();
      };
    }

    const 교사보고1Btn = document.getElementById('버튼_1단계완료교사보고');
    if (교사보고1Btn) {
      교사보고1Btn.onclick = () => {
        location.href = `./teacher.html?방=${encodeURIComponent(현재방코드)}`;
      };
    }

    const 이동2Btn = document.getElementById('버튼_2단계이동');
    if (이동2Btn) {
      이동2Btn.onclick = () => {
        앱상태.단계해금.이단계 = true;
        로컬저장하기();
        단계전환(2);
      };
    }

    const 담당국가Select = document.getElementById('선택_담당국가');
    if (담당국가Select) {
      담당국가Select.onchange = () => {
        if (이단계검수활성 && 이단계현재예측도형) {
          이단계통관화면갱신(이단계현재예측도형, 85);
        }
      };
    }

    const 시작2Btn = document.getElementById('버튼_2단계시작하기');
    const 종료2Btn = document.getElementById('버튼_2단계검수종료');
    if (시작2Btn) 시작2Btn.onclick = () => 이단계검수시작();
    if (종료2Btn) 종료2Btn.onclick = () => 이단계검수종료();

    const 맞았어2Btn = document.getElementById('버튼_2단계맞았어');
    if (맞았어2Btn) {
      맞았어2Btn.onclick = async () => {
        if (!이단계검수활성) return;
        이단계검수통계.맞음 += 1;
        const el = document.getElementById('카운트_2단계맞음');
        if (el) el.textContent = String(이단계검수통계.맞음);
        document.getElementById('영역_2단계오답교정')?.classList.add('hidden');

        const 대상 = 코인적립대상가져오기(2, 앱상태.활동단위, 앱상태.현재참여자번호);
        const 주체 = 주체데이터보장(대상.단위, 대상.번호);
        주체.코인 = Number(주체.코인 ?? 500) + 100;
        if (대상.단위 === 단위정규화(앱상태.활동단위) && 대상.번호 === 앱상태.현재참여자번호) {
          const 코인El = document.getElementById('표시_무역코인');
          if (코인El) 코인El.textContent = `${주체.코인} 코인`;
        }
        await 원격참여자안전저장(대상.단위, 대상.번호, 주체);
      };
    }

    const 틀렸어2Btn = document.getElementById('버튼_2단계틀렸어');
    if (틀렸어2Btn) {
      틀렸어2Btn.onclick = async () => {
        if (!이단계검수활성) return;
        이단계검수통계.틀림 += 1;
        const el = document.getElementById('카운트_2단계틀림');
        if (el) el.textContent = String(이단계검수통계.틀림);
        document.getElementById('영역_2단계오답교정')?.classList.remove('hidden');

        const 대상 = 코인적립대상가져오기(2, 앱상태.활동단위, 앱상태.현재참여자번호);
        const 주체 = 주체데이터보장(대상.단위, 대상.번호);
        주체.코인 = Number(주체.코인 ?? 500) - 50;
        if (대상.단위 === 단위정규화(앱상태.활동단위) && 대상.번호 === 앱상태.현재참여자번호) {
          const 코인El = document.getElementById('표시_무역코인');
          if (코인El) 코인El.textContent = `${주체.코인} 코인`;
        }
        await 원격참여자안전저장(대상.단위, 대상.번호, 주체);
      };
    }

    document.querySelectorAll('.버튼_2단계정답선택').forEach((btn) => {
      btn.onclick = async () => {
        const 실제도형 = btn.dataset.correct2;
        const srcEl = 현재입력소스엘리먼트가져오기();
        const 주체 = 현재주체데이터();
        if (srcEl) {
          await 도형샘플실제추가(실제도형, srcEl, 주체);
        }
        document.getElementById('영역_2단계오답교정')?.classList.add('hidden');
      };
    });

    const 교사확인2Btn = document.getElementById('버튼_2단계교사확인');
    if (교사확인2Btn) {
      교사확인2Btn.onclick = () => {
        location.href = `./teacher.html?방=${encodeURIComponent(현재방코드)}`;
      };
    }

    document.querySelectorAll('.버튼_3단계도형출제').forEach((btn) => {
      btn.onclick = () => 삼단계문제출제하기(btn.dataset.qshape);
    });

    const 동시참여자Select = document.getElementById('선택_동시참여자');
    if (동시참여자Select) {
      동시참여자Select.onchange = (e) => {
        if (단위정규화(앱상태.삼단계설정.활동단위) === '학생 개인별') {
          동시참여모둠셀렉트갱신(parseInt(e.target.value, 10) || 1, true);
        }
      };
    }

    const 단상OBtn = document.getElementById('버튼_3단계단상O');
    const 단상XBtn = document.getElementById('버튼_3단계단상X');
    if (단상OBtn) {
      단상OBtn.onclick = () => {
        삼단계단상선택OX = 'O';
        document.getElementById('영역_3단계교과서이유')?.classList.add('hidden');
        document.getElementById('영역_3단계교사채점')?.classList.remove('hidden');
      };
    }
    if (단상XBtn) {
      단상XBtn.onclick = () => {
        삼단계단상선택OX = 'X';
        document.getElementById('영역_3단계교과서이유')?.classList.remove('hidden');
        document.getElementById('영역_3단계교사채점')?.classList.remove('hidden');
      };
    }

    const 채점맞음Btn = document.getElementById('버튼_3단계채점맞음');
    const 채점틀림Btn = document.getElementById('버튼_3단계채점틀림');
    if (채점맞음Btn) 채점맞음Btn.onclick = () => 삼단계교사채점완료(true);
    if (채점틀림Btn) 채점틀림Btn.onclick = () => 삼단계교사채점완료(false);

    const 자리OBtn = document.getElementById('버튼_자리제출O');
    if (자리OBtn) {
      자리OBtn.onclick = async () => {
        if (!삼단계현재문항) return;
        const 번호 = Math.max(1, parseInt(document.getElementById('선택_동시참여자')?.value, 10) || 1);
        const 단위 = 단위정규화(앱상태.삼단계설정.활동단위);
        const 대상모둠번호 = 단위 === '학생 개인별'
          ? (parseInt(document.getElementById('선택_동시참여모둠')?.value, 10) || 학생배정모둠가져오기(번호))
          : 번호;
        const 표시라벨 = 단위 === '학생 개인별'
          ? `${번호}번 학생 (${대상모둠번호}모둠)`
          : 현재주체라벨가져오기(단위, 번호);

        삼단계현재문항.동시제출목록 = (삼단계현재문항.동시제출목록 || []).filter((x) => x.번호 !== 번호);
        삼단계현재문항.동시제출목록.push({
          번호,
          모둠번호: 대상모둠번호,
          주체라벨: 표시라벨,
          선택OX: 'O',
          이유목록: []
        });
        document.getElementById('영역_자리학생이유')?.classList.add('hidden');
        동시제출목록갱신();
        await 원격방안전저장(삼단계현재문항);
      };
    }

    const 자리XBtn = document.getElementById('버튼_자리제출X');
    if (자리XBtn) {
      자리XBtn.onclick = () => {
        if (!삼단계현재문항) return;
        document.getElementById('영역_자리학생이유')?.classList.remove('hidden');
      };
    }

    const 자리X확정Btn = document.getElementById('버튼_자리학생X확정');
    if (자리X확정Btn) {
      자리X확정Btn.onclick = async () => {
        if (!삼단계현재문항) return;
        const 번호 = Math.max(1, parseInt(document.getElementById('선택_동시참여자')?.value, 10) || 1);
        const 단위 = 단위정규화(앱상태.삼단계설정.활동단위);
        const 대상모둠번호 = 단위 === '학생 개인별'
          ? (parseInt(document.getElementById('선택_동시참여모둠')?.value, 10) || 학생배정모둠가져오기(번호))
          : 번호;
        const 표시라벨 = 단위 === '학생 개인별'
          ? `${번호}번 학생 (${대상모둠번호}모둠)`
          : 현재주체라벨가져오기(단위, 번호);
        const 체크된이유 = Array.from(document.querySelectorAll('.체크_자리학생이유:checked')).map((el) => el.value);

        삼단계현재문항.동시제출목록 = (삼단계현재문항.동시제출목록 || []).filter((x) => x.번호 !== 번호);
        삼단계현재문항.동시제출목록.push({
          번호,
          모둠번호: 대상모둠번호,
          주체라벨: 표시라벨,
          선택OX: 'X',
          이유목록: 체크된이유
        });
        document.getElementById('영역_자리학생이유')?.classList.add('hidden');
        동시제출목록갱신();
        await 원격방안전저장(삼단계현재문항);
      };
    }

    const 마치기3Btn = document.getElementById('버튼_3단계마치기');
    if (마치기3Btn) 마치기3Btn.onclick = () => 삼단계최종순위공개();

    const 모달취소Btn = document.getElementById('모달_취소버튼');
    if (모달취소Btn) {
      모달취소Btn.onclick = () => {
        const cb = 모달콜백취소;
        모달닫기();
        if (typeof cb === 'function') cb();
      };
    }

    const 모달확인Btn = document.getElementById('모달_확인버튼');
    if (모달확인Btn) {
      모달확인Btn.onclick = () => {
        if (모달PIN모드) {
          const 입력값 = document.getElementById('모달_PIN입력')?.value.trim();
          if (입력값 === 앱상태.교사PIN) {
            const cb = 모달콜백확인;
            모달닫기();
            if (typeof cb === 'function') cb();
          } else {
            document.getElementById('모달_PIN오류')?.classList.remove('hidden');
          }
          return;
        }
        const cb = 모달콜백확인;
        모달닫기();
        if (typeof cb === 'function') cb();
      };
    }

    const 모달PINInput = document.getElementById('모달_PIN입력');
    if (모달PINInput) {
      모달PINInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          document.getElementById('모달_확인버튼')?.click();
        }
      });
    }
  }

  window.addEventListener('DOMContentLoaded', async () => {
    로컬불러오기();
    URL파라미터적용();
    주체데이터보장(앱상태.활동단위, 앱상태.현재참여자번호);
    이벤트연결();
    전체UI갱신();

    await AI엔진초기화();

    if (typeof 수파베이스초기화 === 'function' && 수파베이스초기화()) {
      await 원격데이터동기화();
      if (typeof 원격실시간구독시작 === 'function') {
        원격실시간구독시작(현재방코드, {
          onRoomUpdate: async (원격방) => {
            if (!원격방) return;
            if (Number(원격방.stage) >= 3) {
              일단계QR접속고정 = false;
            }
            원격방메타적용(원격방);
            if (typeof 원격참가자목록불러오기 === 'function') {
              try {
                const 행목록 = await 원격참가자목록불러오기(현재방코드);
                if (Array.isArray(행목록)) {
                  행목록.forEach((행) => {
                    const 변환 = 원격행참여자키변환(행);
                    if (변환) 앱상태.참여자데이터[변환.키] = 변환.데이터;
                  });
                }
              } catch (_) {}
            }
            로컬저장하기();
            전체UI갱신();
            if (앱상태.현재단계 === 3 && 삼단계현재문항) {
              삼단계원격문항반영();
            }
          },
          onParticipantUpdate: (행) => {
            const 변환 = 원격행참여자키변환(행);
            if (!변환) return;
            앱상태.참여자데이터[변환.키] = 변환.데이터;
            로컬저장하기();
            전체UI갱신();
          },
          onGalleryInsert: (항목) => {
            const 변환 = 원격갤러리항목변환(항목);
            if (!변환) return;
            const 이미있음 = 앱상태.수집갤러리.some((g) => g.id && 변환.id && g.id === 변환.id);
            if (!이미있음) {
              앱상태.수집갤러리.push(변환);
              로컬저장하기();
            }
          }
        });
      }
    }
  });
})();