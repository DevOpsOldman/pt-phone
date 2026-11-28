import { createRouter, createWebHashHistory } from 'vue-router'
import Search from './pages/Search.vue'
import Results from './pages/Results.vue'
import History from './pages/History.vue'
import Tasks from './pages/Tasks.vue'
import Settings from './pages/Settings.vue'
import Sites from './pages/Sites.vue'
import SiteEdit from './pages/SiteEdit.vue'
import Downloaders from './pages/Downloaders.vue'
import DownloaderEdit from './pages/DownloaderEdit.vue'
import Solutions from './pages/Solutions.vue'
import SolutionEdit from './pages/SolutionEdit.vue'
import Help from './pages/Help.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/search' },
    { path: '/search', component: Search },
    { path: '/results', component: Results },
    { path: '/history', component: History },
    { path: '/tasks', component: Tasks },
    { path: '/settings', component: Settings },
    { path: '/settings/sites', component: Sites },
    { path: '/settings/sites/:id', component: SiteEdit },
    { path: '/settings/downloaders', component: Downloaders },
    { path: '/settings/downloaders/:id', component: DownloaderEdit },
    { path: '/settings/solutions', component: Solutions },
    { path: '/settings/solutions/:id', component: SolutionEdit },
    { path: '/settings/help', component: Help },
  ],
})
