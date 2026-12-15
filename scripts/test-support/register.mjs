// `node --import ./scripts/test-support/register.mjs <script>` turns the test loader hooks on.
import { register } from 'node:module'

register('./hooks.mjs', import.meta.url)
