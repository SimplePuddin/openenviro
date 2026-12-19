"""No-spill requirements for a finite, initially empty product store."""
from decimal import Decimal, ROUND_CEILING, localcontext

from bounds import need
from flow_evidence import margin
from outlet_evidence import validate_outlet


def size_storage(plant, years):
    """Vary one limit at a time. A buyer can collect only in eligible years."""
    config = validate_outlet(plant)
    buyer = config['buyer']
    storage = config['storage']
    capacity = buyer['capacity'] if buyer else Decimal(0)
    need(1 <= len(years) <= 200, 'Storage horizon')
    with localcontext() as ctx:
        ctx.prec = 110
        mass = [Decimal(0)]
        openings = [0]
        held = peak = minimum = Decimal(0)
        critical = impossible = None
        peak_year = None
        for i, y in enumerate(years, 1):
            year, product = y['year'], y['product']
            need(year == years[0]['year'] + i-1 and product >= 0, 'Product sequence')
            active = bool(buyer and buyer['quality'] and buyer['start'] <= year <= buyer['end'])
            mass.append(mass[-1]+product)
            openings.append(openings[-1]+int(active))
            # Unlimited storage counterfactual. Overflow in the approved plan
            # is never silently credited back into its actual opening stock.
            held = max(Decimal(0), margin(held+product, capacity if active else 0))
            if held > peak:
                peak, peak_year = held, year
            # Unconstrained closing stock is the largest accumulated surplus
            # over a trailing interval. Test every interval against storage.
            for start in range(i):
                excess = margin(mass[i]-mass[start], storage)
                count = openings[i]-openings[start]
                if excess <= 0:
                    continue
                if count == 0:
                    if impossible is None:
                        impossible = year
                elif excess > minimum*count:
                    minimum = excess/count
                    critical = (years[start]['year'], year)

        def kilograms(x):
            # Guard against residual digits from repeating feed proportions.
            with localcontext() as final:
                final.prec = 65
                return int((x*1000).to_integral_value(rounding=ROUND_CEILING))

        return dict(storageKg=kilograms(peak), peakYear=peak_year,
                    pickupKg=None if impossible is not None else kilograms(minimum),
                    window=None if impossible is not None else critical, blockedYear=impossible)
