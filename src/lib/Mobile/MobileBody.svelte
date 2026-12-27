<script lang="ts">
    import { MobileGUIStack, MobileSearch, MobileSideBar, selectedCharID } from "src/ts/stores.svelte";
    import Settings from "../Setting/Settings.svelte";
    import RealmMain from "../UI/Realm/RealmMain.svelte";
    import RealmTosGate from "../UI/Realm/RealmTosGate.svelte";
    import { risuTosAccepted } from "src/ts/alert";
    import CharacterManager from "../CharacterManager/CharacterManager.svelte";
    import ChatScreen from "../ChatScreens/ChatScreen.svelte";
    import CharConfig from "../SideBars/CharConfig.svelte";
    import { WrenchIcon } from "@lucide/svelte";
    import { language } from "src/lang";
    import SideChatList from "../SideBars/SideChatList.svelte";
    import DevTool from "../SideBars/DevTool.svelte";
    import { isLite } from "src/ts/lite";
    
    import { DBState } from 'src/ts/stores.svelte';
</script>

{#if $MobileSideBar > 0 && $selectedCharID !== -1 && !$isLite}
<div class="w-full px-2 py-1 text-textcolor2 border-b border-b-darkborderc bg-darkbg flex justify-start items-center gap-2">
    <button class="flex-1 border-r border-r-darkborderc" class:text-textcolor={$MobileSideBar === 1} onclick={() => {
        $MobileSideBar = 1
    }}>
        {language.Chat}
    </button>
    <button class="flex-1 border-r border-r-darkborderc" class:text-textcolor={$MobileSideBar === 2} onclick={() => {
        $MobileSideBar = 2
    }}>
        {language.character}
    </button>
    <button class:text-textcolor={$MobileSideBar === 3} onclick={() => {
        $MobileSideBar = 3
    }}>
        <WrenchIcon size={18} />
    </button>
</div>
{/if}
<div class="w-full flex-1 overflow-y-auto bg-bgcolor relative">
    <!-- Guard on selectedCharID: deleting the character from inside these panels
         leaves $MobileSideBar set, which used to keep CharConfig/SideChatList
         mounted against characters[-1]. Fall through to the home screen instead.
         Keep ChatScreen mounted while browsing side panels so returning to chat
         avoids tearing down and re-parsing the entire message DOM. -->
    {#if $selectedCharID !== -1}
        <div class="w-full h-full" class:hidden={$MobileSideBar > 0}>
            <ChatScreen />
        </div>
        {#if $MobileSideBar > 0}
            <div class="w-full flex flex-col p-2 mt-2 h-full">
                {#if $MobileSideBar === 1}
                    <SideChatList bind:chara={DBState.db.characters[$selectedCharID]} />
                {:else if $MobileSideBar === 2}
                    <CharConfig />
                {:else if $MobileSideBar === 3}
                    <DevTool />
                {/if}
            </div>
        {/if}
    {:else if $MobileGUIStack === 0}
        {#if $risuTosAccepted}
            <RealmMain />
        {:else}
            <RealmTosGate />
        {/if}
    {:else if $MobileGUIStack === 1}
        <CharacterManager inline externalSearch={$MobileSearch} />
    {:else if $MobileGUIStack === 2}
        <Settings />
    {/if}
</div>