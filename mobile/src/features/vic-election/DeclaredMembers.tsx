import { apiClient } from '../../api/runtime';
import { useRead } from '../../api/useRead';
import { LinkRow } from '../../design/rows';
import { Text } from '../../design/text';
import { sydneyDay } from '../today/rules';
import {
  declarationFor,
  decodeDeclarations,
  vecIndex,
  type SeatDetail,
  type Contest,
} from './decoders';
import { Block, ExternalRow, shortDate } from './shared';

const load = (signal?: AbortSignal) =>
  apiClient.get('/vic-declarations-2026.json', decodeDeclarations, false, {
    signal,
  });

export function DeclaredMembers({
  seat,
  contest,
  now,
}: {
  seat: SeatDetail;
  contest?: Contest;
  now: Date;
}) {
  const { record, error, retry } = useRead(load);
  const row =
    record && declarationFor(record.data, seat, sydneyDay(now), contest);
  const region = seat.kind === 'region';
  if (!row || !record) {
    if (!error && !record) return null;
    return (
      <Block title="Elected in 2026" testID="vic-declaration-unavailable">
        <Text wordSafe variant="secondary">
          The elected names are unavailable here. Check the Victorian Electoral
          Commission results.
        </Text>
        {error ? <LinkRow title="Try again" onPress={retry} /> : null}
        <ExternalRow title="2026 Victorian election results" url={vecIndex} />
      </Block>
    );
  }
  return (
    <Block
      title={
        region
          ? 'Elected to the Council in 2026'
          : 'Elected to the Assembly in 2026'
      }
      testID="vic-seat-declaration"
    >
      {row.members.map((m) => (
        <Text key={m.name} wordSafe variant="body">
          <Text variant="strong">{m.name}</Text> · {m.party}
        </Text>
      ))}
      <Text wordSafe variant="footnote" tone="inkSoft">
        {region ? 'In election order. ' : ''}These results exclude later
        membership changes.
      </Text>
      <Text wordSafe variant="footnote" tone="inkSoft">
        {record.stale ? 'Saved copy · ' : ''}
        {record.data.source} · {shortDate(record.data.fetched)} · CC BY 4.0
      </Text>
      {region ? (
        <ExternalRow
          title={`View the official ${seat.name} Region result`}
          url={row.url}
          testID="vic-council-source"
        />
      ) : null}
    </Block>
  );
}
