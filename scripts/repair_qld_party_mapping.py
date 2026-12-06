"""Check the stale Green Shirts mapping; --apply is a Jake-approved DB operation.

Default is strictly read-only. Never run --apply against production without Jake.
python3 -m scripts.repair_qld_party_mapping --db /path/to/parli.db
"""
import argparse
from decimal import Decimal
import json
from pathlib import Path
import sqlite3

RECIPIENT = 'Green Shirts Movement Australia LTD'
PREDICATE = "source='qld_ecq' AND recipient=? AND coalesce(recipient_party,'')!=''"


def check(db):
    rows = db.execute(f'SELECT recipient_party,amount FROM ext_donations WHERE {PREDICATE}', (RECIPIENT,)).fetchall()
    return {'rows': len(rows), 'aud': str(sum((Decimal(str(r[1])) for r in rows), Decimal(0))),
            'parties': sorted({r[0] for r in rows})}


def repair(db):
    db.execute('BEGIN IMMEDIATE')
    try:
        before = check(db)
        if before['rows'] == 0:
            db.rollback()
            return before
        if before['rows'] != 20 or Decimal(before['aud']) != Decimal('35247.14') or before['parties'] != ['Greens']:
            raise ValueError(f'Unexpected Green Shirts baseline; no changes made: {before}')
        result = db.execute(f'UPDATE ext_donations SET recipient_party=NULL WHERE {PREDICATE}', (RECIPIENT,))
        if result.rowcount != 20 or check(db)['rows']:
            raise ValueError('Unexpected update count; transaction rolled back')
        db.commit()
        return before
    except BaseException:
        db.rollback()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, required=True)
    parser.add_argument('--apply', action='store_true', help='write the bounded correction; production needs Jake')
    args = parser.parse_args()
    with sqlite3.connect(f'file:{args.db.resolve()}?mode={"rw" if args.apply else "ro"}', uri=True) as db:
        result = repair(db) if args.apply else check(db)
    print(json.dumps({'applied': args.apply and bool(result['rows']), 'baseline': result}))


if __name__ == '__main__':
    main()
