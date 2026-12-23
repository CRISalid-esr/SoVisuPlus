import { Box, TableCell, TableRow } from '@mui/material'
import * as Lingui from '@lingui/core'
import { useState } from 'react'

import { getLocalizedValue } from '@/utils/getLocalizedValue'
import { LanguageChips } from '@/components/LanguageChips'
import useStore from '@/stores/global_store'
import { ExtendedLanguageCode } from '@/types/ExtendLanguageCode'
import RowLabel from './RowLabel'
import {
  DocumentField,
  DocumentLocalizableFieldKey,
} from './BibliographicInformation'
import styles from './Row.module.css'

const Row = ({ field }: { field: DocumentField }) => {
  const lang = Lingui.i18n.locale as ExtendedLanguageCode
  const [selectedLang, setSelectedLang] = useState<string>(lang)
  const [displayEdit, setDisplayEdit] = useState(false)
  const { selectedDocument } = useStore((state) => state.document)

  // Text in the selected language, or in the fallback language when missing
  const { language: shownLang, value: content } = field.hasLanguageSelector
    ? getLocalizedValue(
        selectedDocument?.[field.value as DocumentLocalizableFieldKey] ?? [],
        selectedLang,
        process.env.NEXT_PUBLIC_SUPPORTED_LOCALES?.split(',') || [],
        field.noContentAvailableMessage || '',
      )
    : { language: selectedLang, value: '' }

  const handleLanguageChange = (lang: string) => {
    setSelectedLang(lang)
  }

  return (
    <TableRow sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
      <TableCell component='th' scope='row' sx={{ verticalAlign: 'middle' }}>
        <Box sx={{ alignItems: 'center', display: 'flex', gap: '2rem' }}>
          <RowLabel>{field.title}</RowLabel>

          {field.hasLanguageSelector && !displayEdit && (
            <LanguageChips
              texts={
                selectedDocument?.[
                  field.value as DocumentLocalizableFieldKey
                ] ?? []
              }
              selectedLang={shownLang}
              onLanguageSelect={handleLanguageChange}
              isInline
            />
          )}
        </Box>
      </TableCell>

      <TableCell sx={{ verticalAlign: 'middle' }} className={styles.cell}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {field.component && (
            <field.component
              content={content}
              field={field}
              edit={displayEdit}
              setEdit={setDisplayEdit}
            ></field.component>
          )}
        </Box>
      </TableCell>
    </TableRow>
  )
}
export default Row
