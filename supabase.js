// =========================================================================
// Supabase 연동 및 실시간 동기화 모듈 (한국어 변수/주석 적용)
// =========================================================================

// ★ 본인의 Supabase 프로젝트 URL과 Anon Key로 교체하세요!
const SUPABASE_URL = 'https://rqubsyqtvyfwztsuxrbk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_c1yIaLFA7Rhrenjdw1d5vQ_iSS-yqah';

let 수파베이스클라이언트 = null;
let 현재방코드 = 'class6_5'; // 기본 학급 방 코드 (URL ?방=코드 로 구분 가능)

function 수파베이스초기화() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('방')) {
      현재방코드 = params.get('방').trim();
    }

    if (
      window.supabase &&
      SUPABASE_URL.startsWith('https://') &&
      !SUPABASE_URL.includes('여기에_')
    ) {
      수파베이스클라이언트 = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      console.log('Supabase 연결 성공! 방 코드:', 현재방코드);
      return true;
    }
  } catch (e) {
    console.warn('Supabase 미연결 상태 (로컬 모드로 작동):', e);
  }
  return false;
}

// 방 설정 데이터 불러오기 (없으면 기본 생성)
async function 원격방상태불러오기(기본상태) {
  if (!수파베이스클라이언트) return null;
  try {
    const { data, error } = await 수파베이스클라이언트
      .from('customs_rooms')
      .select('*')
      .eq('room_code', 현재방코드)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      await 수파베이스클라이언트.from('customs_rooms').insert({
        room_code: 현재방코드,
        teacher_pin: 기본상태.교사PIN,
        unit_type: 기본상태.활동단위,
        group_count: 기본상태.모둠수,
        student_count: 기본상태.학생수,
        pass_threshold: 기본상태.통과기준선,
        preset_weight: 기본상태.사전학습비중
      });
      return null;
    }
    return data;
  } catch (e) {
    console.error('원격 방 상태 조회 오류:', e);
    return null;
  }
}

// 방 전체 설정 저장
async function 원격방상태저장하기(앱상태, 현재문항 = null) {
  if (!수파베이스클라이언트) return;
  try {
    await 수파베이스클라이언트.from('customs_rooms').upsert({
      room_code: 현재방코드,
      teacher_pin: 앱상태.교사PIN,
      unit_type: 앱상태.활동단위,
      group_count: 앱상태.모둠수,
      student_count: 앱상태.학생수,
      pass_threshold: 앱상태.통과기준선,
      preset_weight: 앱상태.사전학습비중,
      step2_unlocked: 앱상태.단계해금.이단계,
      step3_unlocked: 앱상태.단계해금.삼단계,
      step3_config: 앱상태.삼단계설정,
      current_question: 현재문항,
      student_group_map: 앱상태.학생모둠배정 || {},
      updated_at: new Date().toISOString()
    });
  } catch (e) {
    console.error('원격 방 상태 저장 오류:', e);
  }
}

// 참여자(모둠/학생) 전체 목록 불러오기
async function 원격참여자목록불러오기() {
  if (!수파베이스클라이언트) return [];
  const { data } = await 수파베이스클라이언트
    .from('customs_participants')
    .select('*')
    .eq('room_code', 현재방코드);
  return data || [];
}

// 개별 참여자(모둠/학생) 코인 및 학습 데이터 저장
async function 원격참여자저장하기(단위, 번호, 주체데이터) {
  if (!수파베이스클라이언트) return;
  const 고유ID = `${현재방코드}_${단위}_${번호}`;
  await 수파베이스클라이언트.from('customs_participants').upsert({
    id: 고유ID,
    room_code: 현재방코드,
    unit_type: 단위,
    participant_no: 번호,
    coins: 주체데이터.코인,
    train_counts: 주체데이터.학습카운트,
    score_applied: 주체데이터.학습점수반영,
    updated_at: new Date().toISOString()
  });
}

// 수집 갤러리 목록 불러오기
async function 원격갤러리불러오기() {
  if (!수파베이스클라이언트) return [];
  const { data } = await 수파베이스클라이언트
    .from('customs_gallery')
    .select('*')
    .eq('room_code', 현재방코드)
    .order('created_at', { ascending: true })
    .limit(80);
  return data || [];
}

// 수집 갤러리에 새 이미지 1건 추가
async function 원격갤러리추가하기(항목) {
  if (!수파베이스클라이언트) return;
  await 수파베이스클라이언트.from('customs_gallery').insert({
    room_code: 현재방코드,
    participant_key: 항목.주체키,
    participant_label: 항목.주체라벨,
    shape_name: 항목.도형,
    data_type: 항목.유형,
    image_data: 항목.이미지DataURL,
    source_label: 항목.출처
  });
}

// 실시간 변경 구독 (교사 화면·3단계 동시 참여 실시간 반영)
function 원격실시간구독시작(콜백함수) {
  if (!수파베이스클라이언트) return;
  수파베이스클라이언트
    .channel(`room_${현재방코드}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', filter: `room_code=eq.${현재방코드}` },
      (payload) => {
        콜백함수(payload);
      }
    )
    .subscribe();
}