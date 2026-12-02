import { Notice } from './Notice'

export function LogoutError() {
  return (
    <div className="mx-auto max-w-md px-4 pt-4">
      <Notice tone="error">Could not log out. Try again.</Notice>
    </div>
  )
}
