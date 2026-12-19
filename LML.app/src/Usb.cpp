#define NOMINMAX
#include <windows.h>
#include <memory>
#include <portabledevice.h>
#include <portabledeviceapi.h>

#include <wrl/client.h>
template <class T> struct CComHeapPtr
{
    T *m_pData = nullptr;
    ~CComHeapPtr()
    {
        CoTaskMemFree(m_pData);
    }
    T **operator&()
    {
        return &m_pData;
    }
    operator T *()
    {
        return m_pData;
    }
};
template <class T> struct CComPtr : Microsoft::WRL::ComPtr<T>
{
    HRESULT CoCreateInstance(REFCLSID cls)
    {
        return ::CoCreateInstance(cls, nullptr, CLSCTX_INPROC_SERVER, __uuidof(T),
                                  (void **)this->GetAddressOf());
    }
    operator T *() const
    {
        return this->Get();
    }
    T **operator&()
    {
        return this->GetAddressOf();
    }
};
#include <algorithm>
#include <map>
#include <string>
#include <vector>
using namespace std;
void check(HRESULT hr)
{
    if (FAILED(hr))
        throw hr;
}
// Reasons the PC shows distinct messages for; anything else is reported with its HRESULT.
const HRESULT NO_DEVICE = MAKE_HRESULT(SEVERITY_ERROR, FACILITY_ITF, 0x201);
const HRESULT MANY_DEVICES = MAKE_HRESULT(SEVERITY_ERROR, FACILITY_ITF, 0x202);
const HRESULT UNCLEAR_STORAGE = MAKE_HRESULT(SEVERITY_ERROR, FACILITY_ITF, 0x203);
const HRESULT FOLDER_CONFLICT = MAKE_HRESULT(SEVERITY_ERROR, FACILITY_ITF, 0x204);
using Values = CComPtr<IPortableDeviceValues>;
Values values()
{
    Values v;
    check(v.CoCreateInstance(CLSID_PortableDeviceValues));
    return v;
}
wstring str(Values v, REFPROPERTYKEY key)
{
    CComHeapPtr<WCHAR> s;
    return SUCCEEDED(v->GetStringValue(key, &s)) && s ? wstring(s.m_pData) : L"";
}
struct Session
{
    CComPtr<IPortableDevice> dev;
    CComPtr<IPortableDeviceContent> content;
    CComPtr<IPortableDeviceProperties> props;
    CComPtr<IPortableDeviceResources> resources;
    map<wstring, wstring> ids;
    map<wstring, ULONGLONG> sizes;
    wstring model;
    ULONGLONG space = 0;
    template <class F> void each(wstring parent, F f)
    {
        CComPtr<IEnumPortableDeviceObjectIDs> it;
        check(content->EnumObjects(0, parent.c_str(), nullptr, &it));
        CComPtr<IPortableDeviceKeyCollection> keys;
        check(keys.CoCreateInstance(CLSID_PortableDeviceKeyCollection));
        for (auto key :
             {WPD_OBJECT_ORIGINAL_FILE_NAME, WPD_OBJECT_NAME, WPD_OBJECT_SIZE, WPD_OBJECT_CONTENT_TYPE,
              WPD_FUNCTIONAL_OBJECT_CATEGORY, WPD_STORAGE_FREE_SPACE_IN_BYTES, WPD_STORAGE_TYPE})
            check(keys->Add(key));
        while (true)
        {
            CComHeapPtr<WCHAR> id;
            DWORD n = 0;
            check(it->Next(1, &id, &n));
            if (!n)
                break;
            Values v;
            check(props->GetValues(id, keys, &v));
            wstring name = str(v, WPD_OBJECT_ORIGINAL_FILE_NAME);
            if (name.empty())
                name = str(v, WPD_OBJECT_NAME);
            f(wstring(id.m_pData), name, v);
        }
    }
    // The child folder called name, or empty when there is none. A file of that name or two
    // such folders would make the target ambiguous.
    wstring find(wstring parent, wstring name)
    {
        wstring result;
        each(parent, [&](wstring id, wstring label, Values v) {
            if (!_wcsicmp(label.c_str(), name.c_str()))
            {
                GUID type;
                check(v->GetGuidValue(WPD_OBJECT_CONTENT_TYPE, &type));
                if (type != WPD_CONTENT_TYPE_FOLDER || !result.empty())
                    throw FOLDER_CONFLICT;
                result = id;
            }
        });
        return result;
    }
    bool holdsLibrary(wstring storage)
    {
        auto music = find(storage, L"Music");
        return !music.empty() && !find(music, L"LML").empty();
    }
    wstring folder(wstring parent, wstring name)
    {
        auto result = find(parent, name);
        if (!result.empty())
            return result;
        auto v = values();
        check(v->SetStringValue(WPD_OBJECT_PARENT_ID, parent.c_str()));
        check(v->SetStringValue(WPD_OBJECT_NAME, name.c_str()));
        check(v->SetStringValue(WPD_OBJECT_ORIGINAL_FILE_NAME, name.c_str()));
        check(v->SetGuidValue(WPD_OBJECT_CONTENT_TYPE, WPD_CONTENT_TYPE_FOLDER));
        check(v->SetGuidValue(WPD_OBJECT_FORMAT, WPD_OBJECT_FORMAT_PROPERTIES_ONLY));
        CComHeapPtr<WCHAR> id;
        check(content->CreateObjectWithPropertiesOnly(v, &id));
        return id.m_pData;
    }
    void open(bool probe)
    {
        CComPtr<IPortableDeviceManager> mgr;
        check(mgr.CoCreateInstance(CLSID_PortableDeviceManager));
        check(mgr->RefreshDeviceList());
        DWORD n = 0;
        check(mgr->GetDevices(nullptr, &n));
        if (!n)
            throw NO_DEVICE;
        vector<LPWSTR> raw(n);
        check(mgr->GetDevices(raw.data(), &n));
        vector<wstring> devices;
        for (auto s : raw)
            if (s)
            {
                wstring key = s;
                CoTaskMemFree(s);
                wstring low = key;
                transform(low.begin(), low.end(), low.begin(), ::towlower);
                if (low.find(L"usb#vid_") != wstring::npos)
                    devices.push_back(key);
            }
        if (devices.empty())
            throw NO_DEVICE;
        if (devices.size() > 1)
            throw MANY_DEVICES;
        auto id = devices.front().c_str();
        WCHAR label[512] = {};
        DWORD len = 512;
        check(mgr->GetDeviceFriendlyName(id, label, &len));
        model = id;

        check(dev.CoCreateInstance(CLSID_PortableDeviceFTM));
        auto v = values();
        check(v->SetStringValue(WPD_CLIENT_NAME, L"LML"));
        check(dev->Open(id, v));
        check(dev->Content(&content));
        check(content->Properties(&props));
        check(content->Transfer(&resources));
        struct Storage
        {
            wstring id;
            ULONGLONG free;
        };
        vector<Storage> fixed, other;
        each(WPD_DEVICE_OBJECT_ID, [&](wstring obj, wstring, Values p) {
            GUID cat;
            if (SUCCEEDED(p->GetGuidValue(WPD_FUNCTIONAL_OBJECT_CATEGORY, &cat)) &&
                cat == WPD_FUNCTIONAL_CATEGORY_STORAGE)
            {
                DWORD type = 0;
                if (FAILED(p->GetUnsignedIntegerValue(WPD_STORAGE_TYPE, &type)))
                    type = WPD_STORAGE_TYPE_UNDEFINED;
                // 0 means the phone did not report free space; the PC then skips that check.
                ULONGLONG free = 0;
                if (FAILED(p->GetUnsignedLargeIntegerValue(WPD_STORAGE_FREE_SPACE_IN_BYTES, &free)))
                    free = 0;
                (type == WPD_STORAGE_TYPE_FIXED_RAM ? fixed : other).push_back({obj, free});
            }
        });
        // Internal storage wins over cards. Samsung's Dual Messenger and Secure Folder show their
        // own profile as a second internal storage: use the one that already holds Music/LML,
        // and on a first sync the main profile, which the phone lists first.
        auto &pool = fixed.empty() ? other : fixed;
        if (pool.empty())
            throw E_ACCESSDENIED;
        const Storage *chosen = &pool.front();
        if (pool.size() > 1)
        {
            vector<const Storage *> used;
            for (auto &s : pool)
                if (holdsLibrary(s.id))
                    used.push_back(&s);
            if (used.size() > 1)
                throw UNCLEAR_STORAGE;
            if (used.size() == 1)
                chosen = used.front();
        }
        wstring storage = chosen->id;
        space = chosen->free;
        if (probe)
            return;
        auto root = folder(folder(storage, L"Music"), L"LML");
        for (wstring name : {L"Audio", L"Covers", L"Lyrics", L"State", L"Updates"})
        {
            auto dir = folder(root, name);
            ids[name] = dir;
            each(dir, [&](wstring obj, wstring file, Values p) {
                if (file.empty() || file.find_first_of(L"/\\\t\r\n") != wstring::npos)
                    return;
                ULONGLONG size = 0;
                check(p->GetUnsignedLargeIntegerValue(WPD_OBJECT_SIZE, &size));
                auto key = name + L"/" + file;
                if (ids.count(key))
                    throw FOLDER_CONFLICT;
                ids[key] = obj;
                sizes[key] = size;
            });
        }
    }
};
#define API extern "C" __declspec(dllexport) HRESULT
#define END                                                                                                  \
    catch (HRESULT hr)                                                                                       \
    {                                                                                                        \
        return hr;                                                                                           \
    }                                                                                                        \
    catch (...)                                                                                              \
    {                                                                                                        \
        return E_FAIL;                                                                                       \
    }
API Connect(Session **out, BSTR *info, BOOL probe)
try
{
    auto p = make_unique<Session>();
    p->open(probe);
    wstring list = p->model + L"\n" + to_wstring(p->space);
    for (auto &item : p->sizes)
        list += L"\n" + item.first + L"\t" + to_wstring(item.second);
    *info = SysAllocString(list.c_str());
    *out = p.release();
    return S_OK;
}
END API Disconnect(Session *p)
{
    delete p;
    return S_OK;
}
API Fetch(Session *p, LPCWSTR path, BYTE *bytes, DWORD length)
try
{
    if (p->sizes.at(path) != length)
        return E_FAIL;
    CComPtr<IStream> stream;
    DWORD block = 0;
    check(p->resources->GetStream(p->ids.at(path).c_str(), WPD_RESOURCE_DEFAULT, STGM_READ, &block, &stream));
    while (length)
    {
        DWORD done = 0;
        check(stream->Read(bytes, min(length, 262144ul), &done));
        if (!done)
            return E_FAIL;
        bytes += done;
        length -= done;
    }
    return S_OK;
}
END API Put(Session *p, LPCWSTR path, BYTE *bytes, DWORD length)
try
{
    wstring key = path;
    auto slash = key.find(L'/');
    wstring name = key.substr(slash + 1);
    if (p->ids.count(key))
        return E_FAIL;
    auto v = values();
    check(v->SetStringValue(WPD_OBJECT_PARENT_ID, p->ids.at(key.substr(0, slash)).c_str()));
    check(v->SetStringValue(WPD_OBJECT_NAME, name.c_str()));
    check(v->SetStringValue(WPD_OBJECT_ORIGINAL_FILE_NAME, name.c_str()));
    check(v->SetUnsignedLargeIntegerValue(WPD_OBJECT_SIZE, length));
    check(v->SetGuidValue(WPD_OBJECT_CONTENT_TYPE, WPD_CONTENT_TYPE_GENERIC_FILE));
    check(v->SetGuidValue(WPD_OBJECT_FORMAT, WPD_OBJECT_FORMAT_UNSPECIFIED));
    CComPtr<IStream> stream;
    DWORD block = 0;
    check(p->content->CreateObjectWithPropertiesAndData(v, &stream, &block, nullptr));
    DWORD left = length;
    while (left)
    {
        DWORD done = 0;
        check(stream->Write(bytes, min(left, block ? block : 65536ul), &done));
        if (!done)
            return E_FAIL;
        left -= done;
        bytes += done;
    }
    check(stream->Commit(STGC_DEFAULT));
    CComPtr<IPortableDeviceDataStream> ds;
    check(stream->QueryInterface(IID_PPV_ARGS(&ds)));
    CComHeapPtr<WCHAR> id;
    check(ds->GetObjectID(&id));
    p->ids[key] = id;
    p->sizes[key] = length;
    return S_OK;
}
END API Drop(Session *p, LPCWSTR path)
try
{
    CComPtr<IPortableDevicePropVariantCollection> items;
    check(items.CoCreateInstance(CLSID_PortableDevicePropVariantCollection));
    PROPVARIANT prop = {};
    prop.vt = VT_LPWSTR;
    prop.pwszVal = const_cast<LPWSTR>(p->ids.at(path).c_str());
    check(items->Add(&prop));
    if (p->content->Delete(PORTABLE_DEVICE_DELETE_NO_RECURSION, items, nullptr) != S_OK)
        return E_FAIL;
    p->ids.erase(path);
    p->sizes.erase(path);
    return S_OK;
}
END
