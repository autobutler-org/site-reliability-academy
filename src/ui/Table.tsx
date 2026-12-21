import { useId, type ReactNode } from 'react'

import styles from './Table.module.css'

export type TableColumn = {
  readonly id: string
  readonly header: ReactNode
  readonly align?: 'start' | 'end'
}

export type TableRow = {
  readonly id: string
  readonly cells: Readonly<Record<string, ReactNode>>
}

export type TableProps = {
  readonly caption: ReactNode
  readonly columns: readonly TableColumn[]
  readonly rows: readonly TableRow[]
  readonly rowHeader?: string
}

const alignClass = (column: TableColumn) => (column.align === 'end' ? styles.end : undefined)

export function Table({ caption, columns, rows, rowHeader }: TableProps) {
  const captionId = useId()
  return (
    <div className={styles.scroll} role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className={styles.table}>
        <caption id={captionId}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col" className={alignClass(column)}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) =>
                column.id === rowHeader ? (
                  <th key={column.id} scope="row" className={alignClass(column)}>
                    {row.cells[column.id]}
                  </th>
                ) : (
                  <td key={column.id} className={alignClass(column)}>
                    {row.cells[column.id]}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
