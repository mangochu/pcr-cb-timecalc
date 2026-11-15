/** 給 <dialog @click> 用：點在對話框外面（背景）就關閉；點在框內的空白處不算 */
export function closeOnBackdrop(e: MouseEvent) {
  const dialog = e.currentTarget as HTMLDialogElement
  if (e.target !== dialog) return
  const box = dialog.getBoundingClientRect()
  const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
  if (!inside) dialog.close()
}
