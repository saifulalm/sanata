import io

p = 'frontend-next/src/lib/adminResources.ts'
with open(p, encoding='utf-8') as f:
    s = f.read()

old = 'Authorization: *** ${process.env.API_TOKEN ?? ""}`'
new = 'Authorization: `${process.env.API_TOKEN ?? ""}`'

count = s.count(old)
print('old occurrences:', count)
s = s.replace(old, new)
with open(p, 'w', encoding='utf-8') as f:
    f.write(s)
print('done')
