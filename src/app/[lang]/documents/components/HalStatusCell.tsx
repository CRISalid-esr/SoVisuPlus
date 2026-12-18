import AttachFileIcon from '@mui/icons-material/AttachFile'

import useStore from '@/stores/global_store'
import {
  ACTION_REQUIRED_DEPOSIT_STATUSES,
  Document,
  IN_MODERATION_DEPOSIT_STATUSES,
} from '@/types/Document'
import { BibliographicPlatform } from '@/types/BibliographicPlatform'
import HalStatusCellBadge, {
  HalActionRights,
  HalStatusCellType,
} from './HalStatusCellBadge'
import AttachFileOffIcon from '@/app/theme/icons/AttachFileOffIcon'
import { isPerson, Person } from '@/types/Person'
import { PersonIdentifierType } from '@/types/PersonIdentifier'
import { isResearchUnit, OrganizationUnit } from '@/types/OrganizationUnit'
import { halCollectionUnitLabel } from '@/types/HalCollectionUnit'

const halSubmitTypeToHalSubmitTypeIcon = (halSubmitType: string | null) => {
  switch (halSubmitType) {
    case 'annex':
    case 'file':
      return <AttachFileIcon />
    case 'notice':
      return <AttachFileOffIcon />
    default:
      return null
  }
}

const HalStatusCell = ({
  row,
  rights,
}: {
  row: { original: Document }
  rights?: HalActionRights
}) => {
  const { currentPerspective } = useStore((state) => state.user)

  const halRecord = row.original.records.find(
    (record) => record.platform === BibliographicPlatform.HAL,
  )

  if (!halRecord) {
    const { halDepositStatus } = row.original
    if (
      halDepositStatus &&
      ACTION_REQUIRED_DEPOSIT_STATUSES.includes(halDepositStatus)
    ) {
      return (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.ActionRequired}
          halDepositStatus={halDepositStatus}
          documentUid={row.original.uid}
        />
      )
    }
    if (
      halDepositStatus &&
      IN_MODERATION_DEPOSIT_STATUSES.includes(halDepositStatus)
    ) {
      return (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.InModeration}
          halDepositStatus={halDepositStatus}
          documentUid={row.original.uid}
        />
      )
    }
    if (isPerson(currentPerspective)) {
      const person = currentPerspective as Person
      return person.hasIdentifier(PersonIdentifierType.idhals) ? (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.OutsideHal}
          documentUid={row.original.uid}
        />
      ) : (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.OutsideHalMissingId}
        />
      )
    }
    if (isResearchUnit(currentPerspective)) {
      const unit = currentPerspective as OrganizationUnit
      return unit.hasIdHAL() ? (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.OutsideHal}
          documentUid={row.original.uid}
        />
      ) : (
        <HalStatusCellBadge
          rights={rights}
          type={HalStatusCellType.OutsideHalMissingId}
        />
      )
    }
    return (
      <HalStatusCellBadge
        rights={rights}
        type={HalStatusCellType.OutsideHal}
        documentUid={row.original.uid}
      />
    )
  }

  const { halSubmitType } = halRecord
  const halSubmitTypeIcon = halSubmitTypeToHalSubmitTypeIcon(halSubmitType)

  const collections = halRecord.matchingHalCollectionLabels(currentPerspective)

  // Document.hasBeenUpdated (changes made in SoVisu+ since the HAL record) is
  // not shown yet: it will get its own badge once implemented
  if (collections) {
    return (
      <HalStatusCellBadge
        rights={rights}
        type={HalStatusCellType.InCollection}
        icon={halSubmitTypeIcon}
        halSubmitType={halSubmitType}
        acronyms={collections}
      />
    )
  }

  return (
    <HalStatusCellBadge
      rights={rights}
      type={HalStatusCellType.OutOfCollection}
      icon={halSubmitTypeIcon}
      halSubmitType={halSubmitType}
      acronyms={(currentPerspective?.currentHalCollectionUnits ?? []).map(
        halCollectionUnitLabel,
      )}
    />
  )
}
export default HalStatusCell
