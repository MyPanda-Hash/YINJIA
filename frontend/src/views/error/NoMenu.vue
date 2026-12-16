<template>
  <el-empty class="no-menu" :description="tt('当前账号暂无可用菜单，请联系管理员检查角色权限。')">
    <el-button type="primary" @click="leave">{{ tt('退出登录') }}</el-button>
  </el-empty>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const user = useUserStore()
function leave() {
  user.logout()
  router.replace('/login')
}
</script>
