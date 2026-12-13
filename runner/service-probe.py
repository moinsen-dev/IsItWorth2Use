"""Fixed VM-side client. Only the workbench, outside the guest, decides the outcome."""
import http.client
import json
import subprocess
import sys
import time
from urllib.parse import quote

ORIGIN = "http://127.0.0.1:8888"


def request(method, path, body=None, allow_missing=False, ready=False):
    conn = http.client.HTTPConnection("127.0.0.1", 8888, timeout=3 if ready else 25)
    try:
        conn.request(method, path, json.dumps(body) if body is not None else None,
                     {"Content-Type": "application/json"} if body is not None else {})
        response = conn.getresponse()
        if response.status == 404 and allow_missing:
            return None
        if not 200 <= response.status < 300:
            raise ValueError(f"{method} returned HTTP {response.status}")
        if ready:
            return True
        data = response.read(256001)
        if len(data) > 256000:
            raise ValueError("Response exceeds observation limit")
        return json.loads(data) if data else None
    finally:
        conn.close()


def substitute(template, query, fact=None):
    if isinstance(template, dict):
        return {key: substitute(value, query, fact) for key, value in template.items()}
    if isinstance(template, list):
        return [substitute(value, query, fact) for value in template]
    return query if template == "@query" else fact if template == "@fact" else template


def service(action, route, samples):
    memory = "bank" in route
    if memory:
        bank = "/v1/default/banks/" + route["bank"]
    if action == "ready":
        path = "/health" if memory else route.get("ready", route.get("page"))
        for attempt in range(120):
            if subprocess.run(["/usr/bin/systemctl", "is-active", "--quiet", route["unit"]], timeout=4).returncode:
                raise ValueError("Service stopped before it became ready")
            try:
                return request("GET", path, ready=True)
            except (OSError, ValueError, http.client.HTTPException):
                if attempt == 119:
                    raise
                time.sleep(1)
    if memory and action == "before":
        if request("PUT", bank, {}).get("bank_id") != route["bank"]:
            raise ValueError("Could not initialize an isolated bank")
    observations = []
    for sample in samples:
        query = sample["input"]
        if action == "write":
            if memory:
                reply = request("POST", bank + "/memories",
                                {"items": [{"content": sample["stored"]}], "async": False})
                if reply.get("success") is not True or reply.get("items_count") != 1 or reply.get("async") is not False:
                    raise ValueError("Server did not confirm a synchronous write")
            else:
                reply = request("POST", route["write"].replace("@query", quote(query, safe="")),
                                substitute(json.loads(route["writeBody"]), query, sample["stored"]))
                if isinstance(reply, dict) and (reply.get("error") or reply.get("success") is False):
                    raise ValueError("Server rejected the write")
            observations.append(True)
            continue
        if memory:
            rows = request("POST", bank + "/memories/recall", {"query": query, "budget": "low"})["results"]
            if not isinstance(rows, list):
                raise ValueError("Missing recall results")
            value = rows[0]["text"] if rows else None
        else:
            body = substitute(json.loads(route["readBody"]), query) if route["readBody"] else None
            value = request("POST" if body is not None else "GET", route["read"].replace("@query", quote(query, safe="")),
                            body, allow_missing=True)
            for key in route["result"].split("."):
                if value is None or value == []:
                    value = None
                    break
                value = value[int(key)] if isinstance(value, list) else value[key]
        if action == "query" and isinstance(value, (int, float)):
            value = json.dumps(value, allow_nan=False)
        if value is not None and (not isinstance(value, str) or len(value) > 750):
            raise ValueError("Expected a bounded text result")
        observations.append(value)
    return observations


def browser(action, route, samples):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as session:
        chromium = session.chromium.launch()
        page = chromium.new_page(service_workers="block", accept_downloads=False)
        page.set_default_timeout(10000)
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(ORIGIN + "/") else r.abort())
        page.goto(ORIGIN + route["page"])
        field = page.locator("css=" + route["field"])
        rows = page.locator("css=" + route["result"])
        field.wait_for()

        def visible():
            values = rows.filter(visible=True).all_inner_texts()
            if len(values) > 100 or any(len(value) > 750 for value in values):
                raise ValueError("Result rows exceed observation limit")
            return values

        before = visible()
        outputs = []
        for sample in samples:
            previous = visible()
            field.fill(sample["input"])
            if route["submit"] == "Enter":
                field.press("Enter")
            else:
                page.locator("css=" + route["submit"]).click()
            if action == "form":
                for _ in range(50):
                    observed = visible()
                    if len(observed) == 1 and observed != previous:
                        break
                    page.wait_for_timeout(100)
                if len(observed) != 1 or observed == previous:
                    raise ValueError("No distinct visible result")
                outputs.append(observed[0])
            else:
                rows.filter(has_text=sample["input"]).first.wait_for()
        if action == "form":
            chromium.close()
            return outputs
        page.reload()
        field.wait_for()
        for _ in range(30):
            values = visible()
            if all(any(s["input"] in v for v in values) for s in samples):
                break
            page.wait_for_timeout(100)
        chromium.close()
        return {"before": before, "after": values}


action, payload = sys.argv[1:]
data = json.loads(payload)
run = browser(action, **data) if action in ("browser", "form") else service(action, **data)
print(json.dumps(run, ensure_ascii=False))
