# Lua 이미지 생성의 요청별 NAI 설정

`generateImage(id, positive, negative, options)`의 네 번째 인자로 해당 요청에만 적용할 설정을 전달할 수 있습니다. 기타봇의 이미지 제공자가 NovelAI일 때 사용합니다. 기존 세 인자 호출과 `orientation`만 전달하는 호출도 유지됩니다.

```lua
onStart = async(function(id)
  local result = generateImage(id, positive, negative, {
    orientation = "portrait",
    nai = {
      model = "nai-diffusion-5-full",
      steps = 20,
      scale = 7,
      cfg_rescale = 0,
      width = 832,
      height = 1216,
      sampler = "k_euler_ancestral",
      noise_schedule = "karras",
      seed = 3194624993
    }
  }):await()

  if type(result) == "string" and result:sub(1, 7) == "Error: " then
    alertError(id, result)
    return
  end
  -- result는 생성된 이미지의 {{inlay::...}} 문자열입니다.
end)
```

`positive`와 `negative`는 모듈이 구성한 프롬프트 문자열입니다. 이 함수는 기존과 같이 저수준 접근 권한이 필요합니다.

## 기본값과 지원 항목

모든 `nai` 항목은 선택 사항입니다. 명시한 값이 기타봇의 저장값보다 우선하며, 생략한 항목은 기존 설정을 사용합니다. 저장된 설정과 다른 요청에는 영향을 주지 않습니다. Lua의 `nil` 또는 외부 입력의 `null`은 생략으로 처리하고, 숫자 `0`은 그대로 유지합니다.

| 항목 | 입력 형식 | 생략 시 |
|---|---|---|
| `model` | 아래 목록의 모델 ID 문자열 | 기타봇 생성 모델 |
| `steps` | 양의 안전한 정수 | 기타봇 단계 수 |
| `scale` | 0 이상의 유한한 숫자 | 기타봇 CFG scale |
| `cfg_rescale` | 0~1의 숫자 | 기타봇 CFG rescale |
| `width`, `height` | 양의 안전한 정수 | 각각 기타봇 너비·높이 |
| `sampler` | 아래 목록의 문자열 | 기타봇 샘플러 |
| `noise_schedule` | 아래 목록의 문자열 | 기타봇 노이즈 스케줄 |
| `seed` | 0~4294967295의 정수 | 매 요청 무작위 |
| `extra_noise_seed` | 0~4294967295의 정수 | 매 요청 무작위 |
| `uncond_scale` | 0 이상의 유한한 숫자 | 기존 요청값인 `1` |

CFG 값의 키는 `cfg`가 아니라 `scale`입니다. 숫자 문자열(`"20"`)은 허용하지 않습니다. 등록되지 않은 키, 잘못된 값, NAI 옵션을 다른 제공자에 전달하는 호출은 요청 전에 `Error: ...`로 반환됩니다. 입력 형식 검사와 별개로 모델별 해상도·단계 수·샘플러 조합 등의 제약은 NovelAI 서버에도 적용됩니다.

샘플러: `k_euler_ancestral`, `k_dpmpp_2s_ancestral`, `k_dpmpp_2m_sde`, `k_euler`, `k_dpmpp_2m`, `k_dpmpp_sde`, `k_dpmpp_2s`, `ddim_v3`.

노이즈 스케줄: `native`, `karras`, `exponential`, `polyexponential`.

모델: `nai-diffusion-5-full`, `nai-diffusion-5-curated`, `nai-diffusion-5-full-medium`, `nai-diffusion-4-5-full`, `nai-diffusion-4-5-curated`, `nai-diffusion-4-full`, `nai-diffusion-4-curated`, `nai-diffusion-4-curated-preview`, `nai-diffusion-3`, `nai-diffusion-furry-3`, `nai-diffusion-2`.

`model`은 생성 요청 본문의 최상위 `model`로 전달합니다. 캐릭터 수 제한, Variety+, SMEA, 참조 이미지 처리도 이 요청의 모델을 기준으로 결정합니다. 기타봇의 모델 선택값은 바꾸지 않습니다. 첨부한 V5 결과의 `model_name: "NovelAI Diffusion V5"`에 해당하는 생성 모델 ID는 `nai-diffusion-5-full`입니다. `model_name`과 `model_hash`는 결과 메타데이터이며 입력 키로 허용하지 않습니다. 이 기능은 `0ADF9AB7` 같은 해시로 서버의 특정 모델 버전을 고정하지 않습니다.

`orientation`은 `nai` 밖에 둡니다. 너비·높이의 기본값과 요청값을 합친 뒤, `landscape`이면 긴 변을 너비에, `portrait`이면 긴 변을 높이에 배치합니다. 지정한 너비·높이를 그대로 사용할 때는 방향을 생략합니다. Variety+를 지원하는 기존 모델에서는 최종 해상도로 관련 값을 계산합니다.

## LightBoard 연동

v1.18.0의 인레이 이름 옵션 `name`도 `nai` 밖에서 함께 사용할 수 있습니다. 예: `{ name = "scene-image", nai = { model = "nai-diffusion-5-full-medium" } }`. 이름은 인레이 저장에만 쓰며 NovelAI 요청 파라미터에는 넣지 않습니다.

이 변경은 PocketRisu의 호출 API를 확장합니다. 로어북의 `[Parameters]`를 읽는 작업은 모듈 또는 `lightboard.image`가 담당합니다. 읽은 설정을 `options.nai`에 넣고, 중간 함수가 네 번째 인자를 최종 `generateImage` 호출까지 전달해야 합니다.

모델 선택을 지원하는 삽화 모듈의 프리셋에서는 다음처럼 작성합니다. 프리셋마다 `model`을 다르게 지정하면 프리셋 전환에 따라 생성 모델도 바뀝니다.

```text
[Parameters]
{
  "model": "nai-diffusion-5-full",
  "steps": 20,
  "scale": 7,
  "cfg_rescale": 0
}
```

## NAI 캐릭터 프롬프트 분리

v1.19.0부터 V4·V4.5 요청에서 `options.characters`에 캐릭터 목록을 직접 지정하면 해당 목록과 `options.use_coords`를 우선합니다. 이때 공통 프롬프트의 `|`는 분리하지 않습니다. 목록을 생략하거나 비워 두면 기존 구분 방식을 사용합니다. V5에서는 기존 구분 방식을 유지합니다.

NAI V4·V4.5·V5에서는 `공통 | 캐릭터 A | 캐릭터 B`를 공통 프롬프트와 `char_captions` 배열로 분리합니다. 모듈이 이미 이 형식으로 출력한다면 호출 형식을 바꿀 필요가 없습니다.

```text
긍정: 화풍, 1boy, 1girl | 왼쪽 남성의 묘사 | 오른쪽 여성의 묘사
부정: lowres | | blue eyes
```

이 예에서는 공통 부정은 `lowres`, 첫 캐릭터의 부정은 빈 문자열, 두 번째 캐릭터의 부정은 `blue eyes`입니다. 캐릭터 부정 슬롯이 부족하면 뒤에 빈 문자열을 채웁니다. `lowres | |`처럼 끝에 있는 빈 슬롯도 보존합니다. 긍정 슬롯보다 많은 부정 슬롯이나 비어 있는 캐릭터 긍정 슬롯은 요청 전에 오류로 알립니다.

`input`과 `v4_prompt.caption.base_caption`에는 공통 긍정만, `negative_prompt`와 `v4_negative_prompt.caption.base_caption`에는 공통 부정만 넣습니다. 캐릭터는 원래 순서대로 각 `char_captions` 배열에 전달합니다. 위치는 자동 배치(`use_coords: false`)를 유지하며, 각 항목의 `centers: [{x: 0.5, y: 0.5}]`는 좌표를 강제하지 않는 기본값입니다.

구분자로 사용하지 않을 파이프는 `\|`로 씁니다. Lua 문자열에서는 `[[Text: A\|B]]`처럼 긴 문자열 표기를 사용하거나, 일반 문자열에서 백슬래시를 이스케이프하여 `"Text: A\\|B"`로 전달합니다. 파이프 바로 앞의 백슬래시는 두 개씩 실제 백슬래시 하나를 뜻하고, 홀수 번째 마지막 백슬래시는 파이프를 문자로 보존합니다. 그 외의 백슬래시는 변경하지 않습니다.

캐릭터 항목은 V4·V4.5에서 최대 6개, V5에서 최대 22개입니다. 만화에서 같은 인물을 여러 패널의 별도 프롬프트로 전달하면 각 항목을 하나씩 셉니다. 초과 항목을 자동 삭제하지 않습니다. [공식 다중 캐릭터 문서](https://docs.novelai.net/en/image/multiplecharacters)

구분자가 없는 요청은 기존 공통 프롬프트를 유지합니다. V3 및 이전 모델, 목록에 없는 모델과 다른 이미지 제공자에서는 파이프 분리를 적용하지 않습니다. 기존 괄호·가중치 처리와 프리셋 문구는 이 기능에서 수정하지 않습니다.
