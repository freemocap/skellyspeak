export type TreeNode = {
  id: string; parent: string | null; label: string; code: string
  kind: 'root' | 'skill'
  color: string; description: string; criterion: string
}
