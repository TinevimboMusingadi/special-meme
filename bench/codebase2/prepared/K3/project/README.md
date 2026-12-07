# kombifare

Fares and daily takings for a small fleet of Harare commuter omnibuses ("kombis"). Fictional.

Conductors record each departure on a till: route, time, passengers and the fare. This package works
out the cash fare (distance band, weekday peak surcharge, student discount, USD or ZiG cash rounding)
and the owner's daily takings sheet (gross, city rank fees, net).

Modules: `money` (Decimal, cash rounding, ZiG/USD), `timeutil` (Harare time, peak hours),
`routes` (route names, distances, fare bands), `fares` (one passenger's fare), `takings` (daily sheet).

Run the tests from this folder:

    python -m unittest discover -s tests -t .
