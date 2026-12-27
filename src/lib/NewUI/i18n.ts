// Bilingual (ko / en) strings for the responsive shell so it integrates cleanly
// without requiring changes across every locale file.

import { DBState } from 'src/ts/stores.svelte'

export interface NewUiLabels {
    home: string
    characters: string
    settings: string
    shortcuts: string
    mainNavigation: string
    back: string
    backToChat: string
    backToList: string
    closePanel: string
    openPanel: string
    toggleSidebar: string
    continueTitle: string
    continueChat: string
    recent: string
    noRecent: string
    noCharacters: string
    pickCharacter: string
    addCharacter: string
    characterManager: string
    searchCharacters: string
    sortOrder: string
    orderMine: string
    orderRecent: string
    archived: string
    clearSearch: string
    noMatch: (q: string) => string
    switchChat: string
    untitledChat: string
    changeModel: string
    allChatBotSettings: string
    modelPresetSettings: string
    chatSettings: string
    chats: string
    editCharacter: string
    expandView: string
    newChat: string
    searchChats: string
    manageChats: string
    noCharacterOpen: string
    noMatchChats: string
    messageCount: (n: number) => string
    authorsNotePlaceholder: string
    pluginsTab: string
    pluginButtons: string
    pluginScreens: string
    noPluginItems: string
    managePlugins: string
    uiModeTitle: string
    uiModeDesc: string
    uiModeAuto: string
    uiModeNew: string
    uiModeClassic: string
    switchToClassic: string
}

const KO: NewUiLabels = {
    home: '홈',
    characters: '캐릭터',
    settings: '설정',
    shortcuts: '빠른 설정',
    mainNavigation: '주요 탐색',
    back: '뒤로',
    backToChat: '채팅으로 돌아가기',
    backToList: '목록으로',
    closePanel: '패널 닫기',
    openPanel: '채팅 패널',
    toggleSidebar: '좌측 패널 열기/닫기',
    continueTitle: '이어 쓰기',
    continueChat: '대화 이어가기',
    recent: '최근 대화',
    noRecent: '최근에 나눈 대화가 없습니다.',
    noCharacters: '아직 캐릭터가 없습니다.',
    pickCharacter: '캐릭터 고르기',
    addCharacter: '캐릭터 추가',
    characterManager: '캐릭터 관리',
    searchCharacters: '캐릭터 검색…',
    sortOrder: '정렬',
    orderMine: '내 순서',
    orderRecent: '최근순',
    archived: '보관됨',
    clearSearch: '검색 지우기',
    noMatch: (q) => `'${q}'에 맞는 캐릭터가 없습니다.`,
    switchChat: '채팅 전환',
    untitledChat: '이름 없는 채팅',
    changeModel: '모델 변경',
    allChatBotSettings: '챗봇 모델 전체 설정',
    modelPresetSettings: '모델 프리셋 관리',
    chatSettings: '이 채팅',
    chats: '채팅 목록',
    editCharacter: '캐릭터 편집',
    expandView: '크게 보기',
    newChat: '새 채팅',
    searchChats: '채팅 검색…',
    manageChats: '채팅 관리',
    noCharacterOpen: '열려 있는 캐릭터가 없습니다.',
    noMatchChats: '일치하는 채팅이 없습니다.',
    messageCount: (n) => `메시지 ${n}개`,
    authorsNotePlaceholder: '이 채팅에만 적용할 작가의 노트…',
    pluginsTab: '플러그인',
    pluginButtons: '플러그인 메뉴',
    pluginScreens: '플러그인 설정',
    noPluginItems: '등록된 플러그인 메뉴가 없습니다.',
    managePlugins: '플러그인 관리',
    uiModeTitle: '화면 레이아웃 (이 기기)',
    uiModeDesc: 'RisuPost식 반응형 쉘과 기존 클래식 화면을 이 기기에서만 전환합니다.',
    uiModeAuto: '자동 (모바일 신규 / PC 클래식)',
    uiModeNew: '신규 반응형 UI',
    uiModeClassic: '클래식 UI',
    switchToClassic: '클래식 UI로 전환',
}

const EN: NewUiLabels = {
    home: 'Home',
    characters: 'Characters',
    settings: 'Settings',
    shortcuts: 'Quick settings',
    mainNavigation: 'Main navigation',
    back: 'Back',
    backToChat: 'Back to chat',
    backToList: 'Back to list',
    closePanel: 'Close panel',
    openPanel: 'Chat panel',
    toggleSidebar: 'Toggle left panel',
    continueTitle: 'Continue',
    continueChat: 'Continue chat',
    recent: 'Recent',
    noRecent: 'No recent conversations yet.',
    noCharacters: 'No characters yet.',
    pickCharacter: 'Pick a character',
    addCharacter: 'Add character',
    characterManager: 'Character manager',
    searchCharacters: 'Search characters…',
    sortOrder: 'Sort order',
    orderMine: 'My order',
    orderRecent: 'Recent',
    archived: 'Archived',
    clearSearch: 'Clear search',
    noMatch: (q) => `No characters match "${q}".`,
    switchChat: 'Switch chat',
    untitledChat: 'Untitled chat',
    changeModel: 'Change model',
    allChatBotSettings: 'All Chat Bot settings',
    modelPresetSettings: 'Manage model presets',
    chatSettings: 'This chat',
    chats: 'Chats',
    editCharacter: 'Edit character',
    expandView: 'Expand',
    newChat: 'New chat',
    searchChats: 'Search chats…',
    manageChats: 'Manage chats',
    noCharacterOpen: 'No character open.',
    noMatchChats: 'No matching chats.',
    messageCount: (n) => `${n} ${n === 1 ? 'message' : 'messages'}`,
    authorsNotePlaceholder: "Per-chat author's note…",
    pluginsTab: 'Plugins',
    pluginButtons: 'Plugin actions',
    pluginScreens: 'Plugin settings',
    noPluginItems: 'No plugin actions registered.',
    managePlugins: 'Manage plugins',
    uiModeTitle: 'Interface layout (this device)',
    uiModeDesc: 'Switch between the responsive mobile/foldable shell and Classic UI on this device only.',
    uiModeAuto: 'Auto (New on mobile / Classic on PC)',
    uiModeNew: 'New responsive UI',
    uiModeClassic: 'Classic UI',
    switchToClassic: 'Switch to Classic UI',
}

export function isKoreanLocale(): boolean {
    const dbLang = DBState.db?.language
    if (dbLang) return dbLang === 'ko'
    try {
        const cached = localStorage.getItem('risu-lang')
        if (cached) return cached === 'ko'
    } catch {}
    return typeof navigator !== 'undefined' && /^ko/i.test(navigator.language || '')
}

export function getNewUiLabels(): NewUiLabels {
    return isKoreanLocale() ? KO : EN
}
