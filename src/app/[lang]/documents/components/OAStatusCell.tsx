import { Document } from '@/types/Document'
import OAStatusCellBadge from '@/app/[lang]/documents/components/OAStatusCellBadge'

const OAStatusCell = ({ row }: { row: { original: Document } }) => {
  const defaultOAStatus = row.original.oaStatus
  const upwOAStatus = row.original.upwOAStatus

  const type =
    upwOAStatus && upwOAStatus !== 'CLOSED'
      ? upwOAStatus
      : (defaultOAStatus ?? upwOAStatus ?? 'UNKNOWN')

  return <OAStatusCellBadge type={type} />
}
export default OAStatusCell
